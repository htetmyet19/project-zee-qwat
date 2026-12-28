"""What a teacher asks the school office, and what an answer changes."""

import pytest
from django.core.management import CommandError, call_command

from apps.accounts.models import Role
from apps.audit.models import AuditLog
from apps.students.models import Enrollment
from apps.teacher_portal.decisions import decide
from apps.teacher_portal.errors import ApiError
from apps.teacher_portal.models import ReviewRequest

LEAVE = {
    "kind": "leave", "reason": "Family", "leave_type": "casual",
    "starts_on": "2026-12-20", "ends_on": "2026-12-21",
}  # fmt: skip


def test_a_new_phone_number_is_saved_only_after_approval(world, hnin, school_admin):
    ask = {"kind": "contact_correction", "reason": "New SIM", "phone": "09 555 0199"}
    sent = hnin("post", "requests/", ask, 201)
    assert hnin("get", "profile/")["phone"] == ""
    decide(admin=school_admin, request_id=sent["id"], approve=True)
    assert hnin("get", "profile/")["phone"] == "09 555 0199"
    hnin.refused("post", "requests/", "no_changes", data=ask)
    assert list(AuditLog.objects.order_by("id").values_list("action", flat=True)) == [
        "teacher_request.created", "user.updated", "teacher_request.approved",
    ]  # fmt: skip


def test_a_double_click_sends_one_request(hnin):
    ask = {"kind": "allocation_change", "reason": "Because"}
    hnin("post", "requests/", ask, 201)
    hnin.refused("post", "requests/", "request_already_sent", 409, ask)
    assert ReviewRequest.objects.count() == 1


def test_leave_dates_are_checked(hnin):
    body = hnin.refused("post", "requests/", "validation_failed", data={**LEAVE, "ends_on": "2026-12-19"})
    assert body["fields"] == {"ends_on": "end_before_start"}
    body = hnin.refused("post", "requests/", "validation_failed", data={**LEAVE, "ends_on": "2027-12-19"})
    assert body["fields"] == {"ends_on": "range_too_long"}
    hnin("post", "requests/", LEAVE, 201)
    hnin.refused("post", "requests/", "leave_overlaps", 409, {**LEAVE, "reason": "again"})
    assert hnin("get", "dashboard/")["leave"]["starts_on"] == "2026-12-20"


def test_requests_are_private_to_their_author(world, hnin, min_, far):
    student = world.students[0].pk
    ask = {"kind": "student_referral", "reason": "Tired", "category": "wellbeing", "student_id": student}
    hnin("post", "requests/", ask, 201)
    assert len(hnin("get", "requests/?kind=student_referral")) == 1
    assert len(hnin("get", f"students/{student}/")["referrals"]) == 1
    assert min_("get", "requests/?kind=student_referral") == far("get", "requests/?kind=student_referral") == []
    assert min_("get", f"students/{student}/")["referrals"] == []
    Enrollment.objects.filter(student=student).update(section=world.c)  # no longer the teacher's student
    assert hnin("get", "requests/?kind=student_referral") == []


def test_an_exam_issue_needs_a_paper_the_teacher_has(hnin, min_, make_paper):
    ask = {"kind": "exam_issue", "reason": "Wrong room", "paper_id": make_paper().pk}
    hnin("post", "requests/", ask, 201)
    min_.refused("post", "requests/", "paper_not_assigned", 404, ask)


@pytest.mark.parametrize("kind", ["", "attendance_correction", "marks_correction", "salary"])
def test_unknown_kinds_are_refused(kind, hnin):
    hnin.refused("post", "requests/", "validation_failed", data={"kind": kind, "reason": "x"})
    hnin.refused("get", f"requests/?kind={kind}", "validation_failed")


def test_only_the_schools_own_admin_decides_and_only_once(world, hnin, school_admin, make_user):
    sent = hnin("post", "requests/", LEAVE, 201)["id"]
    far_admin = make_user("admin@other.test", role=Role.SCHOOL_ADMIN, school=world.far.school)
    for admin in (world.hnin, far_admin):
        with pytest.raises(ApiError):
            decide(admin=admin, request_id=sent, approve=True)
    decide(admin=school_admin, request_id=sent, approve=False, note="Exam week")
    with pytest.raises(ApiError):
        decide(admin=school_admin, request_id=sent, approve=True)
    [row] = hnin("get", "requests/?kind=leave")
    assert (row["status"], row["decision_note"]) == ("rejected", "Exam week")


# --- Demo data --------------------------------------------------------------------


def test_the_demo_gives_a_teacher_something_to_do(db, settings, api):
    from apps.accounts.models import User

    with pytest.raises(CommandError):
        call_command("seed_faculty_demo")  # development only
    settings.DEBUG = True
    with pytest.raises(CommandError):
        call_command("seed_faculty_demo")  # needs seed_demo first
    call_command("seed_demo")
    call_command("seed_faculty_demo")
    before = {model.__name__: model.objects.count() for model in _faculty_models()}
    call_command("seed_faculty_demo")  # a second run adds nothing
    assert before == {model.__name__: model.objects.count() for model in _faculty_models()}

    teacher = api(User.objects.get(email="teacher1@demo.zeeqwat.test"))
    home = teacher("get", "dashboard/")
    assert len(home["attendance"]) == 3 and home["homework_to_check"] >= 1 and home["marks_to_enter"]
    assert home["leave"]["status"] == "approved"
    for path in ("resources/", "exams/", "marks/", "students/"):
        assert teacher("get", path)


def _faculty_models():
    from django.apps import apps

    return [
        model
        for app in ("teacher_portal", "attendance", "assignments", "examinations")
        for model in apps.get_app_config(app).get_models()
    ]
