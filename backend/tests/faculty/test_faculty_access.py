"""Who may use the Faculty API, and what each teacher can see."""

from datetime import UTC, date, datetime

import pytest
from academic_factories import assign, make_section, make_year
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import get_resolver
from drf_spectacular.generators import SchemaGenerator
from freezegun import freeze_time

from apps.academics.models import TeachingAssignment
from apps.accounts.models import Role
from apps.assignments.models import Assignment, LearningResource, Submission
from apps.attendance.models import AttendanceRegister
from apps.audit.models import AuditAction, AuditLog
from apps.students.models import Enrollment
from apps.teacher_portal.models import TeacherFile

READS = [
    "dashboard/", "profile/", "classes/", "requests/?kind=leave", "students/", "attendance/options/",
    "assignments/", "resources/", "exams/", "marks/",
]  # fmt: skip


def homework(world, **values):
    return Assignment.objects.create(
        **{
            "school": world.school,
            "section": world.a,
            "subject": world.maths,
            "created_by": world.hnin,
            "title": "Page 12",
            "instructions": "Do it.",
            "due_at": datetime(2026, 12, 4, 9, tzinfo=UTC),
            "max_points": 10,
            "status": "published",
            "published_at": datetime(2026, 12, 1, 9, tzinfo=UTC),
            **values,
        }
    )


@pytest.mark.parametrize("path", READS)
def test_only_signed_in_teachers_may_read(path, api, hnin, make_user):
    api()("get", path, status=401)
    for role in (Role.SCHOOL_ADMIN, Role.FINANCE, Role.STUDENT, Role.PARENT):
        api(make_user(f"{role}@demo.test", role=role))("get", path, status=403)
    api(make_user("super@demo.test", role=Role.SUPER_ADMIN, school=None))("get", path, status=403)
    hnin("get", path)


def test_a_deactivated_teacher_is_signed_out_on_the_next_request(world, hnin):
    hnin("get", "dashboard/")
    world.hnin.is_active = False
    world.hnin.save()
    hnin("get", "dashboard/", status=401)


def test_writing_needs_a_csrf_token(world):
    from rest_framework.test import APIClient

    client = APIClient(enforce_csrf_checks=True)
    client.force_login(world.hnin)
    assert client.post("/api/teacher/requests/", {"kind": "leave"}, format="json").status_code == 403


def test_every_url_ends_with_a_slash():
    def walk(patterns, prefix=""):
        for item in patterns:
            route = prefix + str(item.pattern)
            yield from walk(item.url_patterns, route) if hasattr(item, "url_patterns") else [route]

    routes = [route for route in walk(get_resolver().url_patterns) if route.startswith("api/teacher/")]
    assert len(routes) == 25
    assert all(route.endswith("/") for route in routes)


def test_records_of_another_school_are_404(world, far, make_paper):
    paper, work = make_paper(), homework(world)
    file = TeacherFile.objects.create(school=world.school, owner=world.hnin, name="a.pdf", size=1)
    handed_in = Submission.objects.create(
        school=world.school, assignment=work, student=world.students[0], submitted_at=work.due_at
    )
    note = LearningResource.objects.create(
        school=world.school, section=world.a, subject=world.maths, created_by=world.hnin, kind="note", title="N"
    )
    register = AttendanceRegister.objects.create(
        school=world.school, section=world.a, date=date(2026, 12, 1), submitted_by=world.hnin
    )
    student = world.students[0].pk
    for method, path in (
        ("get", f"students/{student}/"),
        ("post", f"students/{student}/remarks/"),
        ("get", f"files/{file.pk}/"),
        ("get", f"assignments/{work.pk}/"),
        ("put", f"assignments/{work.pk}/"),
        ("post", f"assignments/{work.pk}/publish/"),
        ("put", f"submissions/{handed_in.pk}/grade/"),
        ("put", f"resources/{note.pk}/"),
        ("delete", f"resources/{note.pk}/"),
        ("post", f"attendance/registers/{register.pk}/corrections/"),
        ("get", f"marks/{paper.pk}/"),
        ("put", f"marks/{paper.pk}/"),
        ("post", f"marks/{paper.pk}/submit/"),
        ("post", f"marks/{paper.pk}/corrections/"),
        ("post", f"exams/papers/{paper.pk}/question-paper/"),
    ):
        far.refused(method, path, "not_found", 404, {} if method != "get" else None)
    far.refused("get", f"attendance/register/?class_id={world.a.pk}&date=2026-12-01", "class_not_assigned", 404)
    far.refused("get", f"attendance/summary/?class_id={world.a.pk}", "class_not_assigned", 404)
    far.refused("get", f"classes/?year_id={world.year.pk}", "not_found", 404)


def test_nothing_can_be_created_with_ids_of_another_school(world, hnin):
    """Every ID a request may carry, one at a time."""
    far_file = TeacherFile.objects.create(school=world.far.school, owner=world.far.teacher, name="a.pdf", size=1)
    good = {
        "class_id": world.a.pk, "subject_id": world.maths.pk, "title": "T", "instructions": "I",
        "due_at": "2026-12-09T16:00", "max_points": 10, "kind": "note", "body": "B", "status": "draft",
    }  # fmt: skip
    for path in ("assignments/", "resources/"):
        for wrong in ({"class_id": world.far.section.pk}, {"subject_id": world.far.subject.pk}):
            hnin.refused("post", path, "subject_not_assigned", 404, {**good, **wrong})
        body = hnin.refused("post", path, "validation_failed", data={**good, "file_id": far_file.pk})
        assert body["fields"] == {"file_id": "file_not_found"}
        # The school in the request is ignored: the row lands in the teacher's own school.
        hnin("post", path, {**good, "school": world.far.school.pk, "school_id": world.far.school.pk}, 201)
    assert set(Assignment.objects.values_list("school", flat=True)) == {world.school.pk}
    assert set(LearningResource.objects.values_list("school", flat=True)) == {world.school.pk}
    # An update cannot move a row either.
    row = Assignment.objects.get()
    hnin.refused(
        "put", f"assignments/{row.pk}/", "subject_not_assigned", 404, {**good, "class_id": world.far.section.pk}
    )
    entry = {"student_id": world.far.student.pk, "status": "present"}
    register = {"class_id": world.a.pk, "date": "2026-12-02", "entries": [entry]}
    hnin.refused("post", "attendance/register/", "roster_mismatch", data=register)
    ask = {"kind": "student_referral", "reason": "r", "category": "academic", "student_id": world.far.student.pk}
    hnin.refused("post", "requests/", "student_not_assigned", 404, ask)
    ask = {"kind": "allocation_change", "reason": "r", "class_id": world.far.section.pk}
    hnin.refused("post", "requests/", "class_not_assigned", 404, ask)


def test_a_teacher_sees_only_their_classes(world, hnin, min_):
    def seen(client):
        return [row["name"]["en"] for row in client("get", "students/")]

    assert seen(hnin) == ["Grade 5 A", "Grade 5 B"]
    assert seen(min_) == ["Grade 5 A", "Grade 5 B"]  # teaches in A, class teacher of B
    hnin.refused("get", f"students/{world.in_c.pk}/", "student_not_assigned", 404)
    hnin.refused("get", f"attendance/register/?class_id={world.c.pk}&date=2026-12-02", "class_not_assigned", 404)


def test_the_class_teacher_has_the_class_but_not_its_subjects(world, min_, make_paper):
    """U Min is the class teacher of 5 B and teaches nothing there."""
    min_("get", f"students/{world.in_b.pk}/")
    min_("get", f"attendance/register/?class_id={world.b.pk}&date=2026-12-02")
    paper = make_paper(section=world.b)
    min_.refused("get", f"marks/{paper.pk}/", "paper_not_assigned", 404)
    min_.refused("put", f"marks/{paper.pk}/", "paper_not_assigned", 404, {"version": 0, "entries": []})
    work = homework(world, section=world.b)
    min_.refused("get", f"assignments/{work.pk}/", "not_found", 404)
    data = {
        "class_id": world.b.pk, "subject_id": world.maths.pk, "title": "T", "instructions": "I",
        "due_at": "2026-12-09T16:00", "max_points": 10,
    }  # fmt: skip
    min_.refused("post", "assignments/", "subject_not_assigned", 404, data)
    classes = min_("get", "classes/")["classes"]
    assert [(row["class_teacher"], len(row["subjects"])) for row in classes] == [(False, 1), (True, 0)]


def test_reassignment_moves_access_to_the_new_teacher(world, hnin, min_, make_paper):
    paper, work = make_paper(section=world.b), homework(world, section=world.b)
    hnin("get", f"marks/{paper.pk}/")
    hnin("get", f"students/{world.in_b.pk}/")
    TeachingAssignment.objects.filter(section=world.b).update(teacher=world.min)
    hnin.refused("get", f"marks/{paper.pk}/", "paper_not_assigned", 404)
    hnin.refused("get", f"students/{world.in_b.pk}/", "student_not_assigned", 404)
    assert hnin("get", "assignments/") == []
    min_("get", f"marks/{paper.pk}/")
    min_("get", f"assignments/{work.pk}/")


def test_a_student_who_moves_class_moves_to_that_classs_teachers(world, hnin, make_user):
    student = world.students[0]
    AttendanceRegister.objects.create(
        school=world.school, section=world.a, date=date(2026, 12, 1), submitted_by=world.hnin
    ).entries.create(school=world.school, student=student, status="late")
    Enrollment.objects.filter(student=student).update(section=world.b)
    record = hnin("get", f"students/{student.pk}/")
    assert record["class"]["name"]["en"] == "Grade 5 B"
    assert record["attendance"]["late"] == 1  # earlier days still count
    Enrollment.objects.filter(student=student).update(section=world.c)
    hnin.refused("get", f"students/{student.pk}/", "student_not_assigned", 404)


def test_classes_of_an_earlier_year_show_no_students(world, hnin):
    old = make_year(world.school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    assign(make_section(old, world.grade, "Z"), world.english, world.hnin)
    body = hnin("get", f"classes/?year_id={old.pk}")
    assert [(row["name"]["en"], row["students"]) for row in body["classes"]] == [("Grade 5 Z", None)]
    now = hnin("get", "classes/")
    assert now["year_id"] == str(world.year.pk)
    assert [len(row["students"]) for row in now["classes"]] == [3, 1]


def test_names_come_in_both_languages_and_ids_are_text(world, hnin):
    row = hnin("get", "classes/")["classes"][0]
    assert row["id"] == str(world.a.pk) and row["room"] == "101"
    assert row["name"] == {"en": "Grade 5 A", "my": "ပဉ္စမတန်း A"}
    assert row["subjects"] == [{"id": str(world.maths.pk), "name": {"en": "Mathematics", "my": "သင်္ချာ"}}]
    assert [s["name"] for s in row["students"]] == [{"en": n, "my": n} for n in ("Bo", "Chit", "Aung")]  # by roll


def test_a_school_without_a_current_year_still_opens(world, hnin):
    world.year.is_current = False
    world.year.save()
    for path in READS:
        hnin("get", path)
    assert hnin("get", "dashboard/")["has_term"] is False


# --- Home -----------------------------------------------------------------------


def test_home_counts_what_the_other_pages_show(world, hnin, make_paper):
    paper = make_paper()
    make_paper(section=world.b, day=date(2026, 12, 20))  # not held yet
    work = homework(world)
    Submission.objects.create(
        school=world.school, assignment=work, student=world.students[0], submitted_at=work.due_at
    )
    home = hnin("get", "dashboard/")
    assert (home["name"]["en"], home["now"], home["has_term"]) == ("Daw Hnin", "2026-12-02T09:10", True)
    assert [(row["class"]["name"]["en"], row["submitted"]) for row in home["attendance"]] == [("Grade 5 A", False)]
    assert home["homework_to_check"] == sum(row["pending"] for row in hnin("get", "assignments/")) == 1
    assert [(row["id"], row["left"]) for row in home["marks_to_enter"]] == [(str(paper.pk), 3)]
    assert home["leave"] is None


def test_home_does_not_ask_for_attendance_at_the_weekend(world, api):
    with freeze_time("2026-12-05 03:00:00"):  # Saturday
        assert api(world.hnin)("get", "dashboard/")["attendance"] == []


# --- Files ----------------------------------------------------------------------


def upload(client, name="paper.pdf", content=b"%PDF-1.4 demo"):
    return client.client.post("/api/teacher/files/", {"file": SimpleUploadedFile(name, content)}, format="multipart")


def test_uploads_are_checked_by_content(hnin, settings):
    good = upload(hnin, "စာ.pdf")
    assert (good.status_code, good.data["name"]) == (201, "စာ.pdf")
    for name, content in (("page.pdf", b"<html>"), ("run.exe", b"MZ"), ("a.svg", b"<svg/>"), ("none", b"%PDF-")):
        bad = upload(hnin, name, content)
        assert (bad.status_code, bad.data["fields"]) == (400, {"file": "file_type_not_allowed"})
    settings.MAX_UPLOAD_BYTES = 10
    assert upload(hnin).data["fields"] == {"file": "file_too_large"}
    assert hnin.client.post("/api/teacher/files/", {}, format="multipart").data["fields"] == {"file": "required"}


def test_a_file_opens_only_for_its_owner_and_the_classs_teacher(world, hnin, min_):
    file = upload(hnin).data["id"]
    response = hnin.client.get(f"/api/teacher/files/{file}/")
    assert b"".join(response.streaming_content) == b"%PDF-1.4 demo"
    assert response["Cache-Control"] == "private, no-store"
    assert response["Content-Disposition"].startswith("attachment")
    min_.refused("get", f"files/{file}/", "not_found", 404)
    homework(world, subject=world.english, created_by=world.min, attachment_id=file)
    teacher_copy = min_.client.get(f"/api/teacher/files/{file}/")
    assert teacher_copy.status_code == 200
    # Read the file to the end so FileResponse closes it (pytest runs with -W error).
    assert b"".join(teacher_copy.streaming_content) == b"%PDF-1.4 demo"
    TeachingAssignment.objects.filter(teacher=world.min).delete()
    min_.refused("get", f"files/{file}/", "not_found", 404)


# --- Audit ----------------------------------------------------------------------


def test_the_audit_log_names_the_class_but_never_private_text(world, hnin):
    hnin("post", f"students/{world.students[0].pk}/remarks/", {"text": "Very private remark"}, 201)
    row = AuditLog.objects.get()
    assert (row.action, row.school, row.actor) == ("student_remark.created", world.school, world.hnin)
    assert row.changes == {"section": [None, "Grade 5 A"]}


def test_every_action_written_by_faculty_is_one_the_admin_page_can_filter():
    import re
    from pathlib import Path

    from django.conf import settings

    apps = Path(settings.BASE_DIR) / "apps"
    text = "".join(
        path.read_text(encoding="utf-8")
        for app in ("teacher_portal", "attendance", "assignments", "examinations")
        for path in (apps / app).glob("*.py")
    )
    written = set(re.findall(r'audit\(\s*teacher, "([a-z_.]+)"', text))
    assert len(written) >= 8
    assert written <= set(AuditAction.values)


def test_the_api_docs_say_which_answers_are_lists(hnin):
    schema = SchemaGenerator().get_schema(request=None, public=True)
    for path in READS:
        answer = schema["paths"][f"/api/teacher/{path.split('?')[0]}"]["get"]["responses"]["200"]
        documented = answer["content"]["application/json"]["schema"]["type"]
        assert documented == ("array" if isinstance(hnin("get", path), list) else "object"), path
