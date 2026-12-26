import pytest
from django.core.management import CommandError, call_command
from django.db import IntegrityError
from rest_framework.test import APIClient

from apps.accounts.models import Role
from apps.audit.models import AuditLog
from apps.student_portal.models import RequestStatus, StudentRequest
from apps.student_portal.services import RequestError, review_request, submit_request

URL = "/api/student/requests/"
LEAVE = {
    "type": "leave",
    "start_date": "2027-01-11",
    "end_date": "2027-01-12",
    "leave_reason": "family",
    "guardian_informed": True,
    "reason": "Family event",
}


def client_for(user):
    client = APIClient()
    client.force_login(user)
    return client


@pytest.fixture
def student(make_user):
    return make_user("s1@demo.test", role=Role.STUDENT)


@pytest.fixture
def classmate(make_user):
    return make_user("s2@demo.test", role=Role.STUDENT)


@pytest.fixture
def outsider(make_user, other_school):
    return make_user("s@other.test", role=Role.STUDENT, school=other_school)


@pytest.fixture
def leave(student):
    return submit_request(student=student, **LEAVE)


def test_submit_leave(student):
    response = client_for(student).post(URL, LEAVE, format="json")
    assert response.status_code == 201
    assert response.data["status"] == "pending"
    row = StudentRequest.objects.get()
    assert (row.student, row.school) == (student, student.school)


def test_protected_fields_in_the_body_are_ignored(student, classmate, other_school):
    body = LEAVE | {
        "status": "approved",
        "student": classmate.pk,
        "school": other_school.pk,
        "review_note": "ok",
    }
    assert client_for(student).post(URL, body, format="json").status_code == 201
    row = StudentRequest.objects.get()
    assert (row.status, row.student, row.school, row.review_note) == (
        "pending",
        student,
        student.school,
        "",
    )


@pytest.mark.parametrize(
    "change,field",
    [
        ({"start_date": None}, "start_date"),
        ({"end_date": None}, "end_date"),
        ({"end_date": "2027-01-10"}, "end_date"),
        ({"leave_reason": ""}, "leave_reason"),
        ({"leave_reason": "holiday"}, "leave_reason"),
        ({"guardian_informed": False}, "guardian_informed"),
        ({"leave_reason": "other", "reason": "   "}, "reason"),
        ({"type": "result_query", "reason": ""}, "reason"),
        ({"reason": "x" * 1001}, "reason"),
        ({"type": "grade_change"}, "type"),
        ({"type": "attendance_correction", "start_date": None}, "start_date"),
    ],
)
def test_invalid_input_names_the_field(student, change, field):
    response = client_for(student).post(URL, LEAVE | change, format="json")
    assert response.status_code == 400 and field in response.data
    assert not StudentRequest.objects.exists()


def test_leave_answers_are_dropped_for_other_types(student):
    body = LEAVE | {"type": "details_correction"}
    assert client_for(student).post(URL, body, format="json").status_code == 201
    row = StudentRequest.objects.get()
    assert (row.start_date, row.end_date, row.leave_reason, row.guardian_informed) == (
        None,
        None,
        "",
        False,
    )


def test_a_common_leave_needs_no_typing(student):
    body = LEAVE | {"leave_reason": "sick", "reason": ""}
    assert client_for(student).post(URL, body, format="json").status_code == 201


def test_all_missing_answers_are_reported_together(student):
    response = client_for(student).post(URL, {"type": "leave"}, format="json")
    assert set(response.data) == {"start_date", "end_date", "leave_reason", "guardian_informed"}


def test_list_shows_only_own_requests(leave, student, classmate, outsider):
    submit_request(student=classmate, **LEAVE)
    submit_request(student=outsider, **LEAVE)
    response = client_for(student).get(URL)
    assert [row["id"] for row in response.data["results"]] == [leave.pk]


@pytest.mark.parametrize("who", ["classmate", "outsider"])
def test_other_students_get_404_everywhere(request, leave, who):
    client = client_for(request.getfixturevalue(who))
    assert client.get(f"{URL}{leave.pk}/").status_code == 404
    assert client.post(f"{URL}{leave.pk}/cancel/").status_code == 404
    leave.refresh_from_db()
    assert leave.status == "pending"


@pytest.mark.parametrize("role", [Role.SCHOOL_ADMIN, Role.FACULTY, Role.FINANCE, Role.PARENT])
def test_other_roles_are_refused(make_user, role):
    client = client_for(make_user("x@demo.test", role=role))
    assert client.get(URL).status_code == 403
    assert client.post(URL, LEAVE, format="json").status_code == 403


def test_signed_out_is_refused(api_client, db):
    assert api_client.get(URL).status_code == 401


def test_post_requires_csrf_token(student):
    client = APIClient(enforce_csrf_checks=True)
    client.force_login(student)
    assert client.post(URL, LEAVE, format="json").status_code == 403


def test_students_cannot_edit_or_delete(leave, student):
    client = client_for(student)
    for method in (client.put, client.patch, client.delete):
        assert method(f"{URL}{leave.pk}/", {"status": "approved"}, format="json").status_code == 405


def test_cancel_works_once(leave, student):
    client = client_for(student)
    response = client.post(f"{URL}{leave.pk}/cancel/")
    assert response.status_code == 200 and response.data["status"] == "cancelled"
    assert client.post(f"{URL}{leave.pk}/cancel/").status_code == 400


def test_reviewed_request_cannot_be_cancelled(leave, student, school_admin):
    review_request(
        reviewer=school_admin, request_id=leave.pk, decision=RequestStatus.APPROVED, note="Fine"
    )
    client = client_for(student)
    assert client.post(f"{URL}{leave.pk}/cancel/").status_code == 400
    assert client.get(f"{URL}{leave.pk}/").data["review_note"] == "Fine"


def test_student_cannot_review(leave, student):
    with pytest.raises(RequestError):
        review_request(reviewer=student, request_id=leave.pk, decision=RequestStatus.APPROVED)


def test_admin_of_another_school_cannot_review(leave, make_user, other_school):
    admin = make_user("a@other.test", role=Role.SCHOOL_ADMIN, school=other_school)
    with pytest.raises(StudentRequest.DoesNotExist):
        review_request(reviewer=admin, request_id=leave.pk, decision=RequestStatus.APPROVED)


def test_changes_are_audited_without_the_reason(leave, student):
    client_for(student).post(f"{URL}{leave.pk}/cancel/")
    logs = AuditLog.objects.filter(target_type="studentrequest").order_by("id")
    assert [log.action for log in logs] == [
        "student_request.submitted",
        "student_request.cancelled",
    ]
    assert "Family event" not in str([log.changes for log in logs])


def test_database_rejects_leave_without_dates(student):
    with pytest.raises(IntegrityError):
        StudentRequest.objects.create(
            school=student.school, student=student, type="leave", leave_reason="sick"
        )


def test_seed_is_safe_to_repeat_and_refuses_production(make_user, settings):
    settings.DEBUG = True
    make_user("student1@demo.zeeqwat.test", role=Role.STUDENT)
    make_user("admin@demo.zeeqwat.test", role=Role.SCHOOL_ADMIN)
    call_command("seed_student_demo")
    call_command("seed_student_demo")
    assert StudentRequest.objects.count() == 3
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed_student_demo")
