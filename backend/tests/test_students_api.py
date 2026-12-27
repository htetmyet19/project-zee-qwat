from datetime import date

import pytest
from academic_factories import enrol, make_grade, make_section, make_student, make_year
from django.db import IntegrityError
from rest_framework.test import APIClient

from apps.accounts.models import Role
from apps.audit.models import AuditLog
from apps.students.api import StudentViewSet
from apps.students.models import Enrollment, Student

STUDENTS = "/api/admin/students/"
STUDENT = {"admission_no": "DPS-0001", "full_name": "Aung Myat", "name_my": "အောင်မြတ်", "date_of_birth": "2016-04-12", "gender": "male"}


def test_create_student_is_audited(admin_client):
    r = admin_client.post(STUDENTS, STUDENT, format="json")
    assert r.status_code == 201 and (r.data["is_active"], r.data["user"], r.data["enrollment"]) == (True, None, None)
    assert AuditLog.objects.get(action="student.created").changes["date_of_birth"] == [None, "2016-04-12"]


def test_student_validation(admin_client, other_school):
    make_student(other_school, "DPS-0001")                                    # same number elsewhere is fine
    assert admin_client.post(STUDENTS, STUDENT, format="json").status_code == 201
    assert admin_client.post(STUDENTS, STUDENT, format="json").data == {"admission_no": ["A student with this admission number already exists."]}
    future = {**STUDENT, "admission_no": "DPS-0002", "date_of_birth": "2999-01-01"}
    assert admin_client.post(STUDENTS, future, format="json").data == {"date_of_birth": ["Date of birth can't be in the future."]}
    assert "gender" in admin_client.post(STUDENTS, {**STUDENT, "admission_no": "DPS-0003", "gender": "x"}, format="json").data


def test_list_search_filters_and_embedded_enrollment(admin_client, school):
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g1, g5 = make_grade(school, "Grade 1", 1), make_grade(school)
    a, b = make_section(year, g5, "A"), make_section(year, g1, "A")
    enrol(make_student(school, "DPS-0001", "Aung Myat"), a, roll_no=1)
    enrol(make_student(school, "DPS-0002", "Su Myat Noe"), b)
    make_student(school, "DPS-0003", "Ye Yint", is_active=False)
    names = lambda q: [s["full_name"] for s in admin_client.get(f"{STUDENTS}?{q}").data["results"]]
    assert names("") == ["Aung Myat", "Su Myat Noe", "Ye Yint"]
    assert names("search=myat") == ["Aung Myat", "Su Myat Noe"] and names("search=DPS-0003") == ["Ye Yint"]
    assert names(f"grade={g5.id}") == ["Aung Myat"] and names(f"section={b.id}") == ["Su Myat Noe"]
    assert names("status=inactive") == ["Ye Yint"] and names(f"academic_year={prev.id}&grade={g5.id}") == []
    row = admin_client.get(f"{STUDENTS}?search=DPS-0001").data["results"][0]
    assert row["enrollment"] == {"id": Enrollment.objects.get(section=a).id, "academic_year": year.id, "section": a.id, "section_name": "Grade 5 A",
                                 "section_name_my": "Grade 5 A", "grade": g5.id, "roll_no": 1, "start_date": "2026-06-01", "end_date": None}


def test_link_and_unlink_account(admin_client, school, make_user):
    s = make_student(school); u = make_user("student1@demo.test", role=Role.STUDENT, full_name="Aung Myat")
    r = admin_client.post(f"{STUDENTS}{s.id}/link-account/", {"user": u.id}, format="json")
    assert r.data["user"] == {"id": u.id, "email": "student1@demo.test", "full_name": "Aung Myat"}
    assert AuditLog.objects.get(action="student.account_linked").changes == {"user": [None, "student1@demo.test"]}
    assert admin_client.post(f"{STUDENTS}{s.id}/unlink-account/").data["user"] is None
    assert AuditLog.objects.get(action="student.account_unlinked").changes == {"user": ["student1@demo.test", None]}
    assert admin_client.post(f"{STUDENTS}{s.id}/unlink-account/").data == {"detail": "This student has no linked account."}


def test_one_account_cannot_link_to_two_students(admin_client, school, make_user):
    u, other = make_user("s1@demo.test", role=Role.STUDENT), make_user("s2@demo.test", role=Role.STUDENT)
    s1, s2 = make_student(school, "DPS-0001"), make_student(school, "DPS-0002")
    admin_client.post(f"{STUDENTS}{s1.id}/link-account/", {"user": u.id}, format="json")
    assert admin_client.post(f"{STUDENTS}{s2.id}/link-account/", {"user": u.id}, format="json").data == {"detail": "This account is already linked to another student."}
    assert admin_client.post(f"{STUDENTS}{s1.id}/link-account/", {"user": other.id}, format="json").data == {"detail": "Unlink the current account first."}
    s2.refresh_from_db(); assert s2.user is None


def test_database_rejects_second_link(school, make_user):
    u = make_user("s1@demo.test", role=Role.STUDENT); make_student(school, "DPS-0001", user=u)
    with pytest.raises(IntegrityError):
        make_student(school, "DPS-0002", user=u)


@pytest.mark.parametrize("kind", ["other_school", "faculty_role"])
def test_link_requires_student_account_of_this_school(admin_client, school, other_school, make_user, kind):
    u = make_user("x@other.test", role=Role.STUDENT, school=other_school) if kind == "other_school" else make_user("t@demo.test")
    s = make_student(school)
    r = admin_client.post(f"{STUDENTS}{s.id}/link-account/", {"user": u.id}, format="json")
    assert r.status_code == 400 and "user" in r.data
    s.refresh_from_db(); assert s.user is None


def test_account_options_lists_unlinked_active_student_accounts(admin_client, school, other_school, make_user):
    make_student(school, user=make_user("s1@demo.test", role=Role.STUDENT))
    make_user("s2@demo.test", role=Role.STUDENT); make_user("s3@demo.test", role=Role.STUDENT, is_active=False)
    make_user("t@demo.test"); make_user("x@other.test", role=Role.STUDENT, school=other_school)
    assert [o["email"] for o in admin_client.get(f"{STUDENTS}account-options/").data] == ["s2@demo.test"]


def test_delete_enrolled_student_is_blocked(admin_client, school):
    s = make_student(school); enrol(s, make_section(make_year(school), make_grade(school)))
    r = admin_client.delete(f"{STUDENTS}{s.id}/")
    assert r.data == {"detail": "Can't delete this student. It is still used by: enrolments (1).", "used_by": {"enrollment": 1}}
    assert Student.objects.filter(pk=s.pk).exists() and not AuditLog.objects.filter(action="student.deleted").exists()


@pytest.mark.parametrize("method,suffix", [("get", ""), ("patch", ""), ("delete", ""), ("post", "link-account/"), ("post", "unlink-account/")])
def test_other_school_student_is_404(admin_client, other_school, method, suffix):
    victim = make_student(other_school)
    assert getattr(admin_client, method)(f"{STUDENTS}{victim.id}/{suffix}", {"full_name": "Hacked"}, format="json").status_code == 404
    victim.refresh_from_db(); assert victim.full_name == "Aung Myat"


@pytest.mark.parametrize("url", [STUDENTS, "/api/admin/enrollments/", f"{STUDENTS}account-options/"])
def test_signed_out_401_and_non_admin_403(api_client, make_user, url):
    assert api_client.get(url).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(url).status_code == 403


def test_admission_date_is_optional_and_audited(admin_client):
    r = admin_client.post(STUDENTS, {**STUDENT, "admission_date": "2026-05-20"}, format="json")
    assert r.data["admission_date"] == "2026-05-20"
    assert AuditLog.objects.get(action="student.created").changes["admission_date"] == [None, "2026-05-20"]
    assert admin_client.post(STUDENTS, {**STUDENT, "admission_no": "DPS-0002"}, format="json").data["admission_date"] is None


def test_embedded_enrollment_keeps_students_who_left(admin_client, school):
    a = make_section(make_year(school), make_grade(school))
    enrol(make_student(school), a, end_date=date(2026, 12, 15))
    row = admin_client.get(f"{STUDENTS}?section={a.id}").data["results"][0]
    assert row["enrollment"]["end_date"] == "2026-12-15"


def test_action_responses_carry_the_current_enrollment(admin_client, school, make_user):
    a = make_section(make_year(school), make_grade(school)); s = make_student(school); enrol(s, a, roll_no=4)
    u = make_user("s1@demo.test", role=Role.STUDENT)
    r = admin_client.post(f"{STUDENTS}{s.id}/link-account/", {"user": u.id}, format="json")
    assert r.status_code == 200 and (r.data["enrollment"]["section"], r.data["enrollment"]["roll_no"]) == (a.id, 4)


def test_status_must_be_known_and_foreign_year_gives_no_rows(admin_client, school, other_school):
    make_year(school); make_student(school)
    assert admin_client.get(f"{STUDENTS}?status=gone").data == {"status": ["Choose one of: active, inactive."]}
    r = admin_client.get(f"{STUDENTS}?academic_year={make_year(other_school).id}")
    assert r.status_code == 200 and r.data["count"] == 0


def test_link_refuses_an_inactive_account_and_options_are_ordered(admin_client, school, make_user):
    off = make_user("off@demo.test", role=Role.STUDENT, is_active=False)
    make_user("b@demo.test", role=Role.STUDENT, full_name="Zin Mar"); make_user("a@demo.test", role=Role.STUDENT, full_name="Aye Aye")
    r = admin_client.post(f"{STUDENTS}{make_student(school).id}/link-account/", {"user": off.id}, format="json")
    assert r.status_code == 400 and "user" in r.data
    assert [o["full_name"] for o in admin_client.get(f"{STUDENTS}account-options/").data] == ["Aye Aye", "Zin Mar"]


def test_schema_run_does_not_touch_the_school(school):
    view = StudentViewSet(); view.swagger_fake_view = True
    assert list(view.get_queryset()) == []
