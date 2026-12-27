from datetime import date

import pytest
from academic_factories import add_curriculum, make_grade, make_section, make_subject, make_year
from django.core.exceptions import ImproperlyConfigured
from rest_framework.test import APIClient, APIRequestFactory

from apps.academics.models import AcademicYear, CurriculumEntry, Section, TeachingAssignment
from apps.academics.serializers import SectionSerializer
from apps.accounts.models import Role, User
from apps.audit.models import AuditLog
from apps.schools.api_base import SchoolScopedSerializer


def test_create_section_with_class_teacher_is_audited(admin_client, school, make_user):
    year, grade = make_year(school), make_grade(school)
    teacher = make_user("t1@demo.test", full_name="Daw Hnin Wai")
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A", "class_teacher": teacher.id}, format="json")
    assert r.status_code == 201 and (r.data["display_name"], r.data["class_teacher_name"]) == ("Grade 5 A", "Daw Hnin Wai")
    assert AuditLog.objects.get(action="section.created").changes["class_teacher"] == [None, teacher.id]


@pytest.mark.parametrize("kind", ["other_school", "student_role", "inactive"])
def test_class_teacher_must_be_active_faculty_of_this_school(admin_client, school, other_school, make_user, kind):
    teacher = {"other_school": lambda: make_user("x@other.test", school=other_school),
               "student_role": lambda: make_user("s@demo.test", role=Role.STUDENT),
               "inactive": lambda: make_user("off@demo.test", is_active=False)}[kind]()
    r = admin_client.post("/api/admin/sections/", {"academic_year": make_year(school).id, "grade": make_grade(school).id, "name": "A", "class_teacher": teacher.id}, format="json")
    assert r.status_code == 400 and "class_teacher" in r.data and not Section.objects.exists()


def test_section_rejects_other_school_year(admin_client, school, other_school):
    r = admin_client.post("/api/admin/sections/", {"academic_year": make_year(other_school).id, "grade": make_grade(school).id, "name": "A"}, format="json")
    assert r.status_code == 400 and "academic_year" in r.data


def test_section_duplicate_name(admin_client, school):
    year, grade = make_year(school), make_grade(school); make_section(year, grade, "A")
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A"}, format="json")
    assert r.data == {"name": ["This grade already has a section with this name in this year."]}


def test_sections_filter_and_order(admin_client, school):
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g1, g5 = make_grade(school, "Grade 1", 1), make_grade(school)
    make_section(year, g5, "B"); make_section(year, g5, "A"); make_section(year, g1, "A"); make_section(prev, g1, "A")
    names = lambda q: [s["display_name"] for s in admin_client.get(f"/api/admin/sections/?{q}").data["results"]]
    assert names(f"academic_year={year.id}") == ["Grade 1 A", "Grade 5 A", "Grade 5 B"]
    assert names(f"academic_year={year.id}&grade={g5.id}") == ["Grade 5 A", "Grade 5 B"]
    assert admin_client.get("/api/admin/sections/?grade=abc").data == {"grade": ["Enter a whole number."]}


def test_subject_name_and_code_rules(admin_client):
    post = lambda body: admin_client.post("/api/admin/subjects/", body, format="json")
    assert post({"name": "Mathematics", "code": "MAT"}).status_code == 201
    assert post({"name": "Art", "code": ""}).status_code == 201 and post({"name": "Music", "code": ""}).status_code == 201
    assert post({"name": "Maths", "code": "MAT"}).data == {"code": ["A subject with this code already exists."]}
    assert post({"name": "Mathematics", "code": ""}).data == {"name": ["A subject with this name already exists."]}


def test_put_curriculum_replaces_subjects_and_audits(admin_client, school):
    year, grade = make_year(school), make_grade(school)
    mya, eng, mat = make_subject(school, "Myanmar", "MYA"), make_subject(school, "English", "ENG"), make_subject(school)
    add_curriculum(year, grade, mya)
    body = {"academic_year": year.id, "grade": grade.id, "subjects": [mat.id, eng.id]}
    r = admin_client.put("/api/admin/curriculum/", body, format="json")
    assert r.status_code == 200 and r.data == {"academic_year": year.id, "grade": grade.id, "subjects": sorted([eng.id, mat.id])}
    rows = admin_client.get(f"/api/admin/curriculum/?academic_year={year.id}&grade={grade.id}").data["results"]
    assert [e["subject_name"] for e in rows] == ["English", "Mathematics"]
    assert AuditLog.objects.get(action="curriculum.updated").changes == {"academic_year": ["2026–2027", "2026–2027"], "subjects": [["Myanmar"], ["English", "Mathematics"]]}
    admin_client.put("/api/admin/curriculum/", body, format="json")
    assert AuditLog.objects.filter(action="curriculum.updated").count() == 1    # unchanged: no entry


def test_curriculum_rejects_other_school_subject(admin_client, school, other_school):
    r = admin_client.put("/api/admin/curriculum/", {"academic_year": make_year(school).id, "grade": make_grade(school).id, "subjects": [make_subject(other_school).id]}, format="json")
    assert r.status_code == 400 and "subjects" in r.data and not CurriculumEntry.objects.exists()


def test_curriculum_subject_with_teacher_cannot_be_removed(admin_client, school, make_user):
    year, grade, mat = make_year(school), make_grade(school), make_subject(school)
    add_curriculum(year, grade, mat)
    TeachingAssignment.objects.create(school=school, academic_year=year, section=make_section(year, grade), subject=mat, teacher=make_user("t1@demo.test"))
    r = admin_client.put("/api/admin/curriculum/", {"academic_year": year.id, "grade": grade.id, "subjects": []}, format="json")
    assert r.data == {"detail": "Remove the teacher assignments for the removed subjects first."} and CurriculumEntry.objects.count() == 1


def test_teacher_options_lists_active_faculty_of_this_school(admin_client, make_user, other_school):
    make_user("b@demo.test", full_name="U Min Thu"); make_user("a@demo.test", full_name="Daw Ei Phyu")
    make_user("off@demo.test", is_active=False); make_user("s@demo.test", role=Role.STUDENT)
    make_user("x@other.test", school=other_school)
    assert [o["full_name"] for o in admin_client.get("/api/admin/teacher-options/").data] == ["Daw Ei Phyu", "U Min Thu"]


@pytest.mark.parametrize("prefix,factory", [("sections", lambda s: make_section(make_year(s), make_grade(s))), ("subjects", make_subject)])
@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_rows_are_404(admin_client, other_school, prefix, factory, method):
    victim = factory(other_school)
    assert getattr(admin_client, method)(f"/api/admin/{prefix}/{victim.id}/", {"name": "Hacked"}, format="json").status_code == 404
    assert type(victim).objects.filter(pk=victim.pk, name=victim.name).exists()


@pytest.mark.parametrize("url", ["/api/admin/sections/", "/api/admin/subjects/", "/api/admin/curriculum/", "/api/admin/teacher-options/"])
def test_signed_out_401_and_non_admin_403(api_client, make_user, url):
    assert api_client.get(url).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(url).status_code == 403


def test_section_room_name_my_and_burmese_label(admin_client, school):
    year, grade = make_year(school), make_grade(school, name_my="ပဉ္စမတန်း")
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A", "room": "Room 12"}, format="json")
    assert (r.data["room"], r.data["name_my"], r.data["display_name"], r.data["display_name_my"]) == ("Room 12", "", "Grade 5 A", "ပဉ္စမတန်း A")
    assert AuditLog.objects.get(action="section.created").changes["room"] == [None, "Room 12"]
    too_long = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "B", "room": "x" * 31}, format="json")
    assert too_long.status_code == 400 and "room" in too_long.data


def test_subject_name_my_and_curriculum_labels(admin_client, school):
    r = admin_client.post("/api/admin/subjects/", {"name": "Science", "name_my": "သိပ္ပံ", "code": "SCI"}, format="json")
    assert r.data["name_my"] == "သိပ္ပံ"
    year, grade = make_year(school), make_grade(school)
    add_curriculum(year, grade, make_subject(school, name_my="သင်္ချာ"), make_subject(school, "Art", ""))
    rows = admin_client.get(f"/api/admin/curriculum/?academic_year={year.id}").data["results"]
    assert [(e["subject_name"], e["subject_name_my"]) for e in rows] == [("Art", "Art"), ("Mathematics", "သင်္ချာ")]


def test_section_grade_name_my_and_teacher_active_flag(admin_client, school, make_user):
    year, grade = make_year(school), make_grade(school, name_my="ပဉ္စမတန်း")
    t = make_user("t1@demo.test")
    with_t, without = make_section(year, grade, "A", class_teacher=t), make_section(year, grade, "B")
    get = lambda s: admin_client.get(f"/api/admin/sections/{s.id}/").data
    assert (get(with_t)["grade_name_my"], get(with_t)["class_teacher_is_active"], get(without)["class_teacher_is_active"]) == ("ပဉ္စမတန်း", True, None)
    User.objects.filter(pk=t.pk).update(is_active=False)
    assert get(with_t)["class_teacher_is_active"] is False


def test_section_without_class_teacher_has_null_teacher_fields(admin_client, school):
    section = make_section(make_year(school), make_grade(school))
    rows = [admin_client.get(f"/api/admin/sections/{section.id}/").data,
            admin_client.get("/api/admin/sections/").data["results"][0]]
    for row in rows:                                                        # keys present, value null
        assert (row["class_teacher"], row["class_teacher_name"], row["class_teacher_is_active"]) == (None, None, None)


def test_unchanged_inactive_class_teacher_can_be_resent_on_patch(admin_client, school, make_user):
    t, off = make_user("t1@demo.test"), make_user("off@demo.test", is_active=False)
    section = make_section(make_year(school), make_grade(school), class_teacher=t)
    User.objects.filter(pk=t.pk).update(is_active=False)
    r = admin_client.patch(f"/api/admin/sections/{section.id}/", {"room": "Room 7", "class_teacher": t.id}, format="json")
    assert r.status_code == 200 and r.data["room"] == "Room 7"                  # same teacher re-sent: accepted
    r = admin_client.patch(f"/api/admin/sections/{section.id}/", {"class_teacher": off.id}, format="json")
    assert r.status_code == 400 and "class_teacher" in r.data                   # a changed teacher must be active


def test_section_year_and_grade_are_fixed_after_create(admin_client, school):
    year, grade = make_year(school), make_grade(school); section = make_section(year, grade)
    other_year = make_year(school, "2027–2028", date(2027, 6, 1), date(2028, 3, 31), is_current=False)
    r = admin_client.patch(f"/api/admin/sections/{section.id}/", {"academic_year": other_year.id, "grade": make_grade(school, "Grade 6", 6).id}, format="json")
    assert r.status_code == 200
    section.refresh_from_db(); assert (section.academic_year_id, section.grade_id) == (year.id, grade.id)


def test_curriculum_list_is_one_reference_page(admin_client, school):
    year, grade = make_year(school), make_grade(school)
    add_curriculum(year, grade, *[make_subject(school, f"Subject {i:02}", f"S{i:02}") for i in range(25)])
    body = admin_client.get(f"/api/admin/curriculum/?academic_year={year.id}").data
    assert (body["count"], len(body["results"]), body["next"]) == (25, 25, None)


def test_duplicate_section_race_returns_400_detail(admin_client, school, monkeypatch):
    year, grade = make_year(school), make_grade(school); make_section(year, grade, "A")
    monkeypatch.setattr(SectionSerializer, "validate", lambda self, attrs: attrs)
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A"}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "This grade already has a section with this name in this year."}


def test_unscoped_writable_related_field_fails_closed(school_admin):
    class Unscoped(SchoolScopedSerializer):
        class Meta:
            model = Section
            fields = ["academic_year", "grade", "name"]
            validators = []

        def school_querysets(self, school):
            return {"academic_year": AcademicYear.objects.filter(school=school)}  # grade forgotten

    request = APIRequestFactory().get("/")
    request.user = school_admin
    with pytest.raises(ImproperlyConfigured, match=r"Unscoped\.grade"):
        Unscoped(context={"request": request})
    assert Unscoped().fields["grade"].queryset.count() == 0                 # no school (schema): empty, no error
