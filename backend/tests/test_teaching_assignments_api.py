import pytest
from academic_factories import add_curriculum, assign, make_grade, make_section, make_subject, make_year

from apps.academics.models import Subject, TeachingAssignment
from apps.academics.serializers import TeachingAssignmentSerializer
from apps.accounts.models import Role, User
from apps.audit.models import AuditLog


def allocation(school):
    year, grade = make_year(school), make_grade(school)
    section, mat = make_section(year, grade), make_subject(school)
    add_curriculum(year, grade, mat)
    return year, section, mat


def test_assign_teacher_takes_year_from_section_and_audits(admin_client, school, make_user):
    year, section, mat = allocation(school); t = make_user("t1@demo.test", full_name="U Min Thu")
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": mat.id, "teacher": t.id}, format="json")
    assert r.status_code == 201 and r.data["academic_year"] == year.id
    assert (r.data["teacher_name"], r.data["subject_name"], r.data["section_name"]) == ("U Min Thu", "Mathematics", "Grade 5 A")
    assert AuditLog.objects.get(action="teaching_assignment.created").changes["teacher"] == [None, t.id]


def test_subject_must_be_in_curriculum(admin_client, school, make_user):
    _, section, _ = allocation(school)
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": make_subject(school, "Art", "").id, "teacher": make_user("t1@demo.test").id}, format="json")
    assert r.data == {"subject": ["This subject isn't in this grade's curriculum for this year."]}


def test_one_teacher_per_subject_per_section(admin_client, school, make_user):
    _, section, mat = allocation(school); assign(section, mat, make_user("t1@demo.test"))
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": mat.id, "teacher": make_user("t2@demo.test").id}, format="json")
    assert r.data == {"subject": ["This subject already has a teacher in this section."]}


@pytest.mark.parametrize("kind", ["other_school", "student_role", "inactive"])
def test_teacher_must_be_active_faculty_of_this_school(admin_client, school, other_school, make_user, kind):
    _, section, mat = allocation(school)
    teacher = {"other_school": lambda: make_user("x@other.test", school=other_school),
               "student_role": lambda: make_user("s@demo.test", role=Role.STUDENT),
               "inactive": lambda: make_user("off@demo.test", is_active=False)}[kind]()
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": mat.id, "teacher": teacher.id}, format="json")
    assert r.status_code == 400 and "teacher" in r.data and not TeachingAssignment.objects.exists()


def test_other_school_section_is_rejected(admin_client, school, other_school, make_user):
    _, foreign_section, _ = allocation(other_school); _, _, mat = allocation(school)
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": foreign_section.id, "subject": mat.id, "teacher": make_user("t1@demo.test").id}, format="json")
    assert r.status_code == 400 and "section" in r.data


def test_change_teacher_audits_diff_and_filters(admin_client, school, make_user):
    _, section, mat = allocation(school); t1, t2 = make_user("t1@demo.test"), make_user("t2@demo.test")
    a = assign(section, mat, t1)
    admin_client.patch(f"/api/admin/teaching-assignments/{a.id}/", {"teacher": t2.id}, format="json")
    assert AuditLog.objects.get(action="teaching_assignment.updated").changes == {"teacher": [t1.id, t2.id]}
    assert admin_client.get(f"/api/admin/teaching-assignments/?teacher={t1.id}").data["count"] == 0
    assert admin_client.get(f"/api/admin/teaching-assignments/?section={section.id}").data["count"] == 1


@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_assignment_is_404(admin_client, other_school, make_user, method):
    _, section, mat = allocation(other_school)
    victim = assign(section, mat, make_user("x@other.test", school=other_school))
    assert getattr(admin_client, method)(f"/api/admin/teaching-assignments/{victim.id}/", {}, format="json").status_code == 404


def test_assignment_rows_carry_burmese_labels(admin_client, school, make_user):
    _, section, mat = allocation(school)
    Subject.objects.filter(pk=mat.pk).update(name_my="သင်္ချာ")
    a = assign(section, mat, make_user("t1@demo.test"))
    row = admin_client.get(f"/api/admin/teaching-assignments/{a.id}/").data
    assert (row["section_name_my"], row["subject_name_my"], row["teacher_is_active"]) == ("Grade 5 A", "သင်္ချာ", True)


def test_inactive_teacher_flag_and_unchanged_resend(admin_client, school, make_user):
    _, section, mat = allocation(school); t = make_user("t1@demo.test")
    a = assign(section, mat, t)
    User.objects.filter(pk=t.pk).update(is_active=False)
    assert admin_client.get(f"/api/admin/teaching-assignments/{a.id}/").data["teacher_is_active"] is False
    assert admin_client.patch(f"/api/admin/teaching-assignments/{a.id}/", {"teacher": t.id}, format="json").status_code == 200
    off = make_user("off@demo.test", is_active=False)
    r = admin_client.patch(f"/api/admin/teaching-assignments/{a.id}/", {"teacher": off.id}, format="json")
    assert r.status_code == 400 and "teacher" in r.data


def test_teaching_assignments_list_is_one_reference_page(admin_client, school, make_user):
    year, grade, t = make_year(school), make_grade(school), make_user("t1@demo.test")
    subjects = [make_subject(school, f"Subject {i:02}", f"S{i:02}") for i in range(25)]
    add_curriculum(year, grade, *subjects); section = make_section(year, grade)
    for s in subjects: assign(section, s, t)
    body = admin_client.get(f"/api/admin/teaching-assignments/?section={section.id}").data
    assert (body["count"], len(body["results"]), body["next"]) == (25, 25, None)


def test_duplicate_assignment_race_returns_400_detail(admin_client, school, make_user, monkeypatch):
    _, section, mat = allocation(school); assign(section, mat, make_user("t1@demo.test"))
    # Both requests passed validation; only the year derivation is kept.
    monkeypatch.setattr(TeachingAssignmentSerializer, "validate", lambda self, attrs: {**attrs, "academic_year": attrs["section"].academic_year})
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": mat.id, "teacher": make_user("t2@demo.test").id}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "This subject already has a teacher in this section."}
    assert TeachingAssignment.objects.count() == 1 and not AuditLog.objects.filter(action="teaching_assignment.created").exists()
