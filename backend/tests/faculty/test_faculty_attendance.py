from datetime import date
from unittest import mock

import pytest
from academic_factories import enrol, make_student
from django.db import IntegrityError, transaction

from apps.attendance import services
from apps.attendance.models import AttendanceEntry, AttendanceRegister
from apps.audit.models import AuditLog
from apps.students.models import Enrollment, Student
from apps.teacher_portal.decisions import decide

TODAY = "2026-12-02"


@pytest.fixture
def payload(world):
    def make(status="present", **changes):
        entries = [{"student_id": str(row.pk), "status": status} for row in world.students]
        return {"class_id": str(world.a.pk), "date": TODAY, "entries": entries, **changes}

    return make


def test_submit_then_the_register_is_locked(world, hnin, min_, payload):
    url = f"attendance/register/?class_id={world.a.pk}&date={TODAY}"
    page = hnin("get", url)
    assert page["register"] is None
    assert [row["code"] for row in page["students"]] == ["DPS-2", "DPS-3", "DPS-1"]  # by roll number
    data = payload()
    data["entries"][0]["status"] = "late"
    hnin("post", "attendance/register/", data, 201)
    saved = hnin("get", url)
    assert saved["register"]["entries"] == {row["student_id"]: row["status"] for row in data["entries"]}
    assert saved["students"] == page["students"]
    assert hnin("get", "dashboard/")["attendance"][0]["submitted"] is True
    for client in (hnin, min_):  # once a day per class, whoever took it
        client.refused("post", "attendance/register/", "register_exists", 409, payload("absent"))
    log = AuditLog.objects.get(action="attendance.submitted")
    assert log.changes == {"section": [None, "Grade 5 A"], "date": [None, TODAY]}


def test_a_missing_student_is_named_and_nothing_is_saved(hnin, payload):
    data = payload()
    missing = data["entries"].pop()
    body = hnin.refused("post", "attendance/register/", "attendance_incomplete", data=data)
    assert list(body["fields"]) == [missing["student_id"]]
    assert not AttendanceRegister.objects.exists()


def test_a_wrong_list_is_refused_whole(world, hnin, payload):
    good = payload()["entries"]
    for extra in (
        {"student_id": str(world.in_b.pk), "status": "present"},  # another class
        {"student_id": str(world.far.student.pk), "status": "present"},  # another school
        good[0],  # twice
        {"student_id": "1; drop", "status": "present"},
        "nonsense",
    ):
        hnin.refused("post", "attendance/register/", "roster_mismatch", data=payload(entries=[*good, extra]))
    hnin.refused("post", "attendance/register/", "attendance_incomplete", data=payload("asleep"))
    hnin.refused("post", "attendance/register/", "invalid_request", data=payload(entries="x"))
    assert not AttendanceEntry.objects.exists()


def test_two_submissions_at_the_same_moment_save_one(world, hnin, payload):
    hnin("post", "attendance/register/", payload(), 201)
    # The second request looked for a register before the first one was saved.
    with mock.patch.object(services, "find_register", return_value=None):
        hnin.refused("post", "attendance/register/", "register_exists", 409, payload())
    values = {"school": world.school, "section": world.a, "date": TODAY, "submitted_by": world.min}
    with pytest.raises(IntegrityError), transaction.atomic():
        AttendanceRegister.objects.create(**values)


def test_a_failure_while_saving_leaves_nothing_behind(hnin, payload):
    with (
        mock.patch.object(AttendanceEntry.objects, "bulk_create", side_effect=RuntimeError),
        pytest.raises(RuntimeError),
    ):
        hnin("post", "attendance/register/", payload(), 201)
    assert not AttendanceRegister.objects.exists()


def test_dates_and_classes_are_checked(world, hnin, payload):
    for changes, code, status in (
        ({"date": "2026-12-03"}, "attendance_future_date", 400),
        ({"date": "2026-05-04"}, "attendance_outside_term", 400),
        ({"date": "2 December"}, "validation_failed", 400),
        ({"class_id": str(world.c.pk)}, "class_not_assigned", 404),
        ({"class_id": "abc"}, "validation_failed", 400),
    ):
        hnin.refused("post", "attendance/register/", code, status, payload(**changes))


def test_an_earlier_term_of_this_year_is_still_open(hnin, payload):
    hnin("post", "attendance/register/", payload(date="2026-09-30"), 201)


def test_the_list_for_a_day_is_who_was_enrolled_that_day(world, hnin):
    new = make_student(world.school, "DPS-20", "New")
    enrol(new, world.a, roll_no=4, start_date=date(2026, 11, 2))
    Enrollment.objects.filter(student=world.students[0]).update(end_date=date(2026, 11, 20))
    Student.objects.filter(pk=world.students[0].pk).update(is_active=False)

    def codes(day):
        page = hnin("get", f"attendance/register/?class_id={world.a.pk}&date={day}")
        return {row["code"] for row in page["students"]}

    assert codes("2026-10-30") == {"DPS-1", "DPS-2", "DPS-3"}
    assert codes("2026-11-20") == {"DPS-1", "DPS-2", "DPS-3", "DPS-20"}
    assert codes(TODAY) == {"DPS-2", "DPS-3", "DPS-20"}


def test_the_list_of_classes_puts_the_teachers_own_class_first(world, min_):
    options = min_("get", "attendance/options/")
    assert [row["class"]["name"]["en"] for row in options["sessions"]] == ["Grade 5 B", "Grade 5 A"]
    assert str(options["first_day"]) == "2026-06-01"
    assert min_("get", "attendance/options/?date=2026-05-04")["sessions"] == []  # before the first term
    min_.refused("get", "attendance/options/?date=2026-12-03", "attendance_future_date")


def test_a_correction_changes_the_register_only_after_approval(world, hnin, payload, school_admin):
    register = hnin("post", "attendance/register/", payload(), 201)["register"]
    student = str(world.students[0].pk)
    url = f"attendance/registers/{register['id']}/corrections/"
    change = {"reason": "Came at 9:20", "changes": [{"student_id": student, "status": "late"}]}
    hnin.refused("post", url, "validation_failed", data={**change, "reason": " "})
    same = [{"student_id": student, "status": "present"}]
    hnin.refused("post", url, "no_changes", data={**change, "changes": same})
    sent = hnin("post", url, change, 201)
    hnin.refused("post", url, "correction_pending", 409, change)

    entry = AttendanceEntry.objects.get(student=student)
    assert entry.status == "present"
    decide(admin=school_admin, request_id=sent["id"], approve=True, note="Checked with the gate")
    entry.refresh_from_db()
    assert entry.status == "late"
    page = hnin("get", f"attendance/register/?class_id={world.a.pk}&date={TODAY}")
    [correction] = page["register"]["corrections"]
    assert (correction["status"], correction["decision_note"]) == ("approved", "Checked with the gate")
    assert correction["changes"] == [{"student_id": student, "from": "present", "to": "late"}]


def test_a_refused_correction_changes_nothing(world, hnin, payload, school_admin):
    register = hnin("post", "attendance/register/", payload(), 201)["register"]
    change = {"reason": "x", "changes": [{"student_id": str(world.students[0].pk), "status": "absent"}]}
    sent = hnin("post", f"attendance/registers/{register['id']}/corrections/", change, 201)
    decide(admin=school_admin, request_id=sent["id"], approve=False)
    assert not AttendanceEntry.objects.exclude(status="present").exists()


def test_totals_count_each_status(world, hnin, payload):
    hnin("post", "attendance/register/", payload("late"), 201)
    hnin("post", "attendance/register/", payload("present", date="2026-12-01"), 201)
    rows = hnin("get", f"attendance/summary/?class_id={world.a.pk}")["students"]
    assert [row["totals"] for row in rows] == [{"present": 1, "late": 1, "absent": 0, "excused": 0}] * 3
    record = hnin("get", f"students/{world.students[0].pk}/")
    assert record["attendance"] == rows[0]["totals"]
