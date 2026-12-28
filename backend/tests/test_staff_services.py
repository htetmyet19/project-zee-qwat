from datetime import date

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from staff_factories import close, make_staff, mark

from apps.audit.models import AuditLog
from apps.schools.api_base import RuleError
from apps.staff import services
from apps.staff.models import AttendanceMonthClose, StaffAttendance, StaffMember
from apps.staff.services import MarkEntry, check_staff_dates, close_month, link_account, save_day, unlink_account


@pytest.fixture(autouse=True)
def today(monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 12, 28))


def entry(staff, status="present", note=""):
    return MarkEntry(staff=staff, status=status, note=note)


@pytest.fixture
def save(school, school_admin):
    def _save(*e, day=date(2026, 12, 21)):
        return save_day(actor=school_admin, school=school, day=day, entries=list(e))

    return _save


def test_save_day_creates_updates_clears_and_audits(school, school_admin, save):
    a = make_staff(school)
    b = make_staff(school, "T-002", "U Min Thu")
    assert save(entry(a), entry(b, "absent", " Sick ")) == 2
    mark_b = StaffAttendance.objects.get(staff=b)
    assert (mark_b.note, mark_b.marked_by, mark_b.school) == ("Sick", school_admin, school)
    assert AuditLog.objects.get(action="staff_attendance.created", target_id=str(mark_b.pk)).changes == {
        "date": [None, "2026-12-21"], "status": [None, "absent"], "note": [None, "Sick"]}
    assert save(entry(a), entry(b, "late", "Sick")) == 1                                   # a unchanged: skipped
    assert AuditLog.objects.get(action="staff_attendance.updated").changes == {
        "date": ["2026-12-21", "2026-12-21"], "status": ["absent", "late"], "note": ["Sick", "Sick"]}
    a_pk = StaffAttendance.objects.get(staff=a).pk
    assert save(entry(a, None)) == 1 and not StaffAttendance.objects.filter(staff=a).exists()
    deleted = AuditLog.objects.get(action="staff_attendance.deleted")
    assert (deleted.target_id, deleted.changes) == (str(a_pk), {"date": ["2026-12-21", None], "status": ["present", None], "note": ["", None]})
    assert save(entry(a, None)) == 0                                                        # nothing to clear
    assert AuditLog.objects.filter(action__startswith="staff_attendance.").count() == 4


def test_one_bad_row_refuses_the_whole_save(school, school_admin, save):
    ok = make_staff(school, "T-001", "Daw Hnin Wai")
    later = make_staff(school, "T-002", "U Min Thu", joined_on=date(2026, 12, 22))
    gone = make_staff(school, "T-003", "Daw Ei Phyu", left_on=date(2026, 12, 20))
    off = make_staff(school, "T-004", "U Aung Naing", is_active=False)
    noted = make_staff(school, "T-005", "Daw Mya Sein")
    with pytest.raises(RuleError) as exc:
        save(entry(ok), entry(later), entry(gone), entry(off), entry(ok, "late"), entry(noted, None, "x"))
    assert exc.value.message == "Nothing was saved. Fix the marked rows and try again."
    assert exc.value.extra == {"rows": {
        str(later.pk): "U Min Thu wasn't on staff on this day.",
        str(gone.pk): "Daw Ei Phyu wasn't on staff on this day.",
        str(off.pk): "U Aung Naing is inactive. Reactivate them to mark a new day.",
        str(ok.pk): "Daw Hnin Wai is in this save more than once.",
        str(noted.pk): "Choose a status for Daw Mya Sein before adding a note.",
    }}
    assert not StaffAttendance.objects.exists() and not AuditLog.objects.exists()


def test_save_rechecks_closed_month_under_the_school_lock(school, school_admin, monkeypatch, save):
    s, real_lock = make_staff(school), services.lock_school
    def close_wins(school_id):                     # the close commits while this save waits for the lock
        close(school, 2026, 11)
        return real_lock(school_id)
    monkeypatch.setattr(services, "lock_school", close_wins)
    with CaptureQueriesContext(connection) as ctx, pytest.raises(RuleError, match="^November 2026 is closed"):
        save(entry(s), day=date(2026, 11, 30))
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)
    assert not StaffAttendance.objects.exists()


def test_staff_dates_cannot_cut_off_marks(school):
    s = make_staff(school, joined_on=date(2026, 1, 5)); mark(s, date(2026, 11, 3)); mark(s, date(2026, 12, 21))
    assert check_staff_dates(s, joined_on=date(2026, 11, 4), left_on=None) == {
        "joined_on": ["The joined date can't be after this person's first attendance mark (2026-11-03)."]}
    assert check_staff_dates(s, joined_on=date(2026, 1, 5), left_on=date(2026, 12, 20)) == {
        "left_on": ["The leaving date can't be before this person's last attendance mark (2026-12-21)."]}
    assert check_staff_dates(s, joined_on=date(2026, 11, 3), left_on=date(2026, 12, 21)) == {}


def test_staff_date_edits_into_a_closed_month_are_refused(school):
    close(school, 2026, 11)
    s = make_staff(school, joined_on=date(2026, 12, 1))
    assert check_staff_dates(s, joined_on=date(2026, 11, 20), left_on=None) == {
        "joined_on": ["November 2026 is closed. Its attendance can't change."]}
    assert check_staff_dates(s, joined_on=date(2026, 12, 2), left_on=None) == {}           # only December changes
    t = make_staff(school, "T-002", joined_on=date(2026, 1, 5))
    assert check_staff_dates(t, joined_on=date(2026, 1, 5), left_on=None) == {}             # nothing changes: never refused
    assert check_staff_dates(t, joined_on=date(2026, 1, 5), left_on=date(2026, 11, 15)) == {
        "left_on": ["November 2026 is closed. Its attendance can't change."]}
    assert check_staff_dates(t, joined_on=date(2026, 1, 5), left_on=date(2026, 11, 30)) == {}   # November stays fully employed
    u = make_staff(school, "T-003", joined_on=date(2026, 1, 5), left_on=date(2026, 10, 15))
    assert check_staff_dates(u, joined_on=date(2026, 1, 5), left_on=None) == {
        "left_on": ["November 2026 is closed. Its attendance can't change."]}


def test_save_day_without_audit_writes_no_entries(school, school_admin):
    s = make_staff(school)
    assert save_day(actor=school_admin, school=school, day=date(2026, 12, 21), entries=[entry(s)], audit=False) == 1
    assert StaffAttendance.objects.count() == 1
    assert not AuditLog.objects.exists()


def test_save_day_refuses_future_days_and_closed_months(school, save):
    s = make_staff(school)
    mark(s, date(2026, 11, 2))
    with pytest.raises(RuleError, match=r"^You can't mark a day in the future\.$"):
        save(entry(s), day=date(2026, 12, 29))
    close(school, 2026, 11)
    for e in (entry(s, "late"), entry(s, None)):
        with pytest.raises(RuleError) as exc:
            save(e, day=date(2026, 11, 2))
        assert exc.value.message == "November 2026 is closed. Its attendance can't change."
    assert StaffAttendance.objects.get(staff=s).status == "present"


def test_employment_bounds_are_inclusive(school, save):
    s = make_staff(school, joined_on=date(2026, 12, 1), left_on=date(2026, 12, 21))
    assert save(entry(s), day=date(2026, 12, 1)) == 1
    assert save(entry(s), day=date(2026, 12, 21)) == 1
    assert StaffAttendance.objects.filter(staff=s).count() == 2


def test_inactive_person_existing_mark_can_be_corrected_or_cleared(school, save):
    s = make_staff(school, is_active=False)
    mark(s, date(2026, 12, 21))
    assert save(entry(s, "late")) == 1
    assert save(entry(s, None)) == 1


def test_close_month_rules_and_audit(school, school_admin):
    def close_it(year, month):
        return close_month(actor=school_admin, school=school, year=year, month=month)

    s = make_staff(school)
    with pytest.raises(RuleError, match=r"^You can close a month on its last day or later\.$"):
        close_it(2026, 12)
    with pytest.raises(RuleError, match=r"^Nothing is marked in this month yet\.$"):
        close_it(2026, 11)
    mark(s, date(2026, 11, 30))
    row = close_it(2026, 11)
    assert (row.school, row.year, row.month, row.closed_by) == (school, 2026, 11, school_admin)
    audit = AuditLog.objects.get(action="staff_attendance.month_closed")
    assert (audit.target_id, audit.changes) == (str(row.pk), {"year": [None, 2026], "month": [None, 11]})
    with pytest.raises(RuleError, match=r"^This month is already closed\.$"):
        close_it(2026, 11)
    with pytest.raises(ValueError):
        close_it(2026, 13)


def test_close_on_the_last_day_and_locks_the_school_row(school, school_admin, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 12, 31))
    mark(make_staff(school), date(2026, 12, 31))
    with CaptureQueriesContext(connection) as ctx:
        close_month(actor=school_admin, school=school, year=2026, month=12)
    assert AttendanceMonthClose.objects.filter(school=school, year=2026, month=12).exists()
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)


def test_link_and_unlink(school, school_admin, make_user):
    u = make_user("t1@demo.test")
    v = make_user("t2@demo.test")
    s = make_staff(school)
    s2 = make_staff(school, "T-002", "U Min Thu")
    linked = link_account(actor=school_admin, staff=s, user=u)
    assert linked.user == u
    assert AuditLog.objects.get(action="staff.account_linked").changes == {"user": [None, "t1@demo.test"]}
    with pytest.raises(RuleError, match=r"^Unlink the current login first\.$"):
        link_account(actor=school_admin, staff=s, user=v)
    with pytest.raises(RuleError, match=r"^This login is already linked to another staff member\.$"):
        link_account(actor=school_admin, staff=s2, user=u)
    unlinked = unlink_account(actor=school_admin, staff=s)
    assert unlinked.user is None
    assert AuditLog.objects.get(action="staff.account_unlinked").changes == {"user": ["t1@demo.test", None]}
    with pytest.raises(RuleError, match=r"^This staff member has no linked login\.$"):
        unlink_account(actor=school_admin, staff=s)
    assert StaffMember.objects.get(pk=s.pk).user is None


def test_link_race_is_refused_by_the_database(school, school_admin, make_user, monkeypatch):
    u = make_user("t1@demo.test")
    make_staff(school, "T-001", user=u)
    b = make_staff(school, "T-002", "U Min Thu")
    real_filter = StaffMember.objects.filter

    def blind_filter(*args, **kwargs):             # the pre-check misses a link made a moment ago
        qs = real_filter(*args, **kwargs)
        return qs.none() if "user" in kwargs else qs

    monkeypatch.setattr(StaffMember.objects, "filter", blind_filter)
    with pytest.raises(RuleError, match=r"^This login is already linked to another staff member\.$"):
        link_account(actor=school_admin, staff=b, user=u)
    b.refresh_from_db()
    assert b.user_id is None
