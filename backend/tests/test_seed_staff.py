from collections import Counter
from datetime import date
from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from freezegun import freeze_time

from apps.accounts.management.commands._demo_staff import _fill_contact_from_login
from apps.accounts.management.commands.seed_demo import DEMO_PASSWORD
from apps.accounts.models import Role, User
from apps.audit.models import AuditLog
from apps.schools.api_base import RuleError
from apps.schools.models import School
from apps.staff.models import AttendanceMonthClose, StaffAttendance, StaffMember
from apps.staff.selectors import month_is_closed, staff_for_user

MON = "2026-12-28 10:00:00+06:30"  # a Monday: November has 21 weekdays, 1–27 December has 19
SEEDED_ACTIVE = 9  # T-001–T-005, F-001, S-001–S-003: active and employed in both months


@pytest.fixture(autouse=True)
def debug_on(settings):
    settings.DEBUG = True


def seed(at):
    out = StringIO()
    with freeze_time(at):
        call_command("seed_demo", stdout=out)
    return out.getvalue()


def demo():
    return School.objects.get(code="demo")


def user(name):
    return User.objects.get(email=f"{name}@demo.zeeqwat.test")


def staff(code):
    return StaffMember.objects.get(school=demo(), staff_code=code)


def marks_in(year, month, **filters):
    return StaffAttendance.objects.filter(school=demo(), date__year=year, date__month=month, **filters)


def test_seed_staff_records_and_links(db):
    seed(MON)
    codes = sorted(StaffMember.objects.filter(school=demo()).values_list("staff_code", flat=True))
    assert codes == ["F-001", "S-001", "S-002", "S-003", "S-004", "T-001", "T-002", "T-003", "T-004", "T-005"]
    assert staff_for_user(user("teacher3")).staff_code == "T-003"
    assert staff_for_user(user("finance")).staff_code == "F-001"
    assert StaffMember.objects.filter(school=demo(), user__isnull=False).count() == 5
    t5 = staff("T-005")
    assert (t5.staff_type, t5.user, t5.name_my) == ("teaching", None, "ဒေါ်ခင်မြတ်")
    assert staff("S-004").left_on == date(2026, 10, 31)
    north = School.objects.get(code="north")
    assert list(
        StaffMember.objects.filter(school=north).order_by("full_name").values_list("staff_code", "staff_type", "user")
    ) == [("N-002", "non_teaching", None), ("N-001", "non_teaching", None)]
    assert not StaffAttendance.objects.filter(school=north).exists()
    assert not StaffMember.objects.filter(school__code="e2e").exists()


def test_seed_closes_the_previous_month_and_leaves_this_one_open(db):
    seed(MON)
    november = marks_in(2026, 11)
    assert november.count() == SEEDED_ACTIVE * 21
    assert month_is_closed(demo(), 2026, 11)
    assert AttendanceMonthClose.objects.get(school=demo(), year=2026, month=11).closed_by.email == "admin@demo.zeeqwat.test"
    assert Counter(november.values_list("status", flat=True)) == {"present": 183, "late": 2, "absent": 2, "leave": 2}
    assert not november.filter(staff__staff_code="S-004").exists()
    december = marks_in(2026, 12)
    assert december.count() == SEEDED_ACTIVE * 19
    assert december.filter(status="late").count() == 2
    assert not month_is_closed(demo(), 2026, 12)
    assert not december.filter(date=date(2026, 12, 28)).exists()
    assert not StaffAttendance.objects.filter(date__week_day__in=[1, 7]).exists()
    assert not AuditLog.objects.filter(action__startswith="staff").exists()


def test_seed_on_the_first_of_a_month(db):
    seed("2027-01-01 10:00:00+06:30")  # a Friday
    assert month_is_closed(demo(), 2026, 12)
    assert marks_in(2026, 12).count() == SEEDED_ACTIVE * 23
    assert not StaffAttendance.objects.filter(date__year=2027).exists()
    assert not month_is_closed(demo(), 2027, 1)
    assert staff("S-004").left_on == date(2026, 11, 30)


def test_seed_on_a_weekend(db):
    seed("2026-12-27 10:00:00+06:30")  # a Sunday
    assert marks_in(2026, 12).count() == SEEDED_ACTIVE * 19
    assert not StaffAttendance.objects.filter(date__in=[date(2026, 12, 26), date(2026, 12, 27)]).exists()
    assert month_is_closed(demo(), 2026, 11)


def test_seed_is_idempotent_and_keeps_admin_changes(db):
    seed(MON)
    t1, t2 = staff("T-001"), staff("T-002")
    StaffAttendance.objects.get(staff=t1, date=date(2026, 11, 2)).delete()
    StaffAttendance.objects.filter(staff=t1, date=date(2026, 12, 1)).update(status="absent")
    StaffAttendance.objects.get(staff=t2, date=date(2026, 12, 2)).delete()
    closed_at = AttendanceMonthClose.objects.get(school=demo(), year=2026, month=11).closed_at

    seed("2026-12-28 15:00:00+06:30")
    assert StaffMember.objects.filter(school=demo()).count() == 10
    assert AttendanceMonthClose.objects.filter(school=demo()).count() == 1
    assert marks_in(2026, 11).count() == SEEDED_ACTIVE * 21 - 1
    assert StaffAttendance.objects.get(staff=t1, date=date(2026, 12, 1)).status == "absent"
    assert StaffAttendance.objects.filter(staff=t2, date=date(2026, 12, 2)).exists()
    assert AttendanceMonthClose.objects.get(school=demo(), year=2026, month=11).closed_at == closed_at
    assert staff("S-004").left_on == date(2026, 10, 31)


def test_seed_a_month_later_keeps_the_dates_and_closes_the_finished_month(db):
    seed(MON)
    seed("2027-01-01 10:00:00+06:30")
    assert staff("S-004").left_on == date(2026, 10, 31)  # joined_on and left_on are set on create only
    assert marks_in(2026, 11).count() == SEEDED_ACTIVE * 21
    assert marks_in(2026, 12).count() == SEEDED_ACTIVE * 23
    assert [(c.year, c.month) for c in AttendanceMonthClose.objects.filter(school=demo())] == [(2026, 12), (2026, 11)]


def test_finance_office_logins_get_records_once_they_exist(db):
    seed(MON)
    manager = User.objects.create_user(
        "manager@demo.zeeqwat.test", "U Kyaw Kyaw", password=DEMO_PASSWORD, role=Role.FINANCE, school=demo()
    )
    out = seed("2026-12-28 15:00:00+06:30")
    f2 = staff_for_user(manager)
    assert f2.staff_code == "F-002"
    assert not StaffMember.objects.filter(school=demo(), staff_code="F-003").exists()
    assert marks_in(2026, 11, staff=f2).count() == 0
    assert marks_in(2026, 12, staff=f2).count() == 19
    assert "manager@ and cashier@ (from seed_finance) get staff records the next time seed_demo runs." in out


def test_seed_links_only_free_logins(db):
    seed(MON)
    teacher1 = user("teacher1")
    StaffMember.objects.filter(school=demo(), staff_code="T-001").update(user=None)
    StaffMember.objects.create(
        school=demo(), staff_code="X-001", full_name="Hand Added", position="Teacher", staff_type="teaching",
        joined_on=date(2020, 1, 6), phone="09 400 000 099", user=teacher1,
    )
    seed("2026-12-28 15:00:00+06:30")
    assert staff("T-001").user is None
    assert staff_for_user(teacher1).staff_code == "X-001"


def test_seed_fills_blank_contact_details_from_the_login_and_keeps_edits(db):
    seed(MON)
    assert staff("T-003").email == "teacher3@demo.zeeqwat.test"
    assert staff("T-005").email == ""  # no login
    StaffMember.objects.filter(school=demo(), staff_code="T-001").update(email="hnin.wai@example.com")
    seed("2026-12-28 15:00:00+06:30")
    assert staff("T-001").email == "hnin.wai@example.com"
    assert staff("T-003").email == "teacher3@demo.zeeqwat.test"


def test_fill_contact_from_login_fills_only_blanks(db):
    seed(MON)
    User.objects.filter(pk=user("teacher2").pk).update(phone="09 777 000 002")
    t2 = staff("T-002")
    t2.phone, t2.email = "", ""
    _fill_contact_from_login(t2)
    t2.refresh_from_db()
    assert (t2.phone, t2.email) == ("09 777 000 002", "teacher2@demo.zeeqwat.test")
    User.objects.filter(pk=user("teacher4").pk).update(phone="09 777 000 004")
    t4 = staff("T-004")
    _fill_contact_from_login(t4)  # the record's own phone is kept
    t4.refresh_from_db()
    assert t4.phone == "09 400 000 004"


def test_seed_prints_the_staff_summary(db):
    out = seed(MON)
    assert "Staff: demo 10 records (5 linked), November 2026 closed; north 2 records." in out


def test_seed_turns_a_staff_rule_error_into_a_command_error(db, monkeypatch):
    def refused(**kwargs):
        raise RuleError("You can't mark a day in the future.")

    monkeypatch.setattr("apps.staff.services.save_day", refused)
    with pytest.raises(CommandError, match="but the staff demo data could not be: You can't mark a day"):
        seed(MON)
    assert user("admin").check_password(DEMO_PASSWORD)
    assert not StaffMember.objects.exists()
