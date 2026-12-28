from datetime import date
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.accounts.models import Role
from apps.audit.models import AuditLog
from apps.examinations.models import ExamDuty, MarkEntry, MarkSheet
from apps.examinations.services import review_sheet
from apps.students.models import Enrollment
from apps.teacher_portal.decisions import decide
from apps.teacher_portal.errors import ApiError
from apps.teacher_portal.models import TeacherFile


@pytest.fixture
def paper(make_paper):
    return make_paper()


@pytest.fixture
def url(paper):
    return f"marks/{paper.pk}/"


@pytest.fixture
def marks(world):
    """Entries for Aung, Bo and Chit. "absent" ticks the box."""

    def make(*values, version=0):
        rows = [
            {"student_id": str(student.pk), "mark": None if value == "absent" else value, "absent": value == "absent"}
            for student, value in zip(world.students, values, strict=False)
        ]
        return {"version": version, "entries": rows}

    return make


def saved(client, url):
    rows = {row["code"]: row for row in client("get", url)["students"]}
    return [(rows[code]["mark"], rows[code]["absent"]) for code in ("DPS-1", "DPS-2", "DPS-3")]


def test_blank_zero_and_absent_stay_apart(hnin, url, marks):
    hnin("put", url, marks(0, "", "absent"))
    assert saved(hnin, url) == [(0, False), (None, False), (None, True)]
    assert MarkEntry.objects.count() == 2
    assert not AuditLog.objects.exists()  # a draft is not worth an entry


def test_burmese_digits_are_numbers(hnin, url, marks):
    hnin("put", url, marks("၄၅", " 07 "))
    assert saved(hnin, url)[:2] == [(45, False), (7, False)]


def test_all_wrong_rows_are_reported_and_nothing_is_saved(world, hnin, url, marks):
    data = marks(51, "7.5", "12a")
    body = hnin.refused("put", url, "marks_invalid", data=data)
    assert list(body["fields"].values()) == ["above_maximum", "invalid_number", "invalid_number"]
    assert body["params"] == {"max": 50}
    data = {"version": 0, "entries": [{"student_id": world.students[0].pk, "mark": 5, "absent": True}]}
    assert list(hnin.refused("put", url, "marks_invalid", data=data)["fields"].values()) == ["absent_with_mark"]
    assert not MarkSheet.objects.exists()


def test_half_marks_only_where_the_exam_allows_them(world, hnin, make_paper):
    paper = make_paper(section=world.b, decimal_places=1)
    data = {"version": 0, "entries": [{"student_id": world.in_b.pk, "mark": "7.5"}]}
    assert hnin("put", f"marks/{paper.pk}/", data)["students"][0]["mark"] == 7.5


def test_submitting_needs_every_student(world, hnin, url, marks):
    body = hnin.refused("post", f"{url}submit/", "marks_invalid", data=marks(42, "", 0))
    assert body["fields"] == {str(world.students[1].pk): "required"}


def test_only_the_school_office_approves_and_publishes(hnin, url, marks, school_admin, make_user, world):
    page = hnin("post", f"{url}submit/", marks(42, 0, "absent"))
    assert (page["status"], page["locked"]) == ("submitted", True)
    hnin.refused("put", url, "marks_locked", 409, marks(1, version=1))
    hnin.refused("post", f"{url}submit/", "marks_locked", 409, marks(1, 1, 1, version=1))
    for word in ("approve", "publish"):
        assert hnin.client.post(f"/api/teacher/{url}{word}/").status_code == 404

    sheet = MarkSheet.objects.get().pk
    far_admin = make_user("admin@other.test", role=Role.SCHOOL_ADMIN, school=world.far.school)
    for admin, status in ((world.hnin, "approved"), (far_admin, "approved"), (school_admin, "published")):
        with pytest.raises(ApiError):  # a teacher, another school, and published before approved
            review_sheet(admin=admin, sheet_id=sheet, status=status)
    review_sheet(admin=school_admin, sheet_id=sheet, status="approved")
    review_sheet(admin=school_admin, sheet_id=sheet, status="published")
    assert hnin("get", url)["status"] == "published"
    assert list(AuditLog.objects.order_by("id").values_list("action", flat=True)) == [
        "marks.submitted", "marks.approved", "marks.published",
    ]  # fmt: skip


def test_a_returned_sheet_can_be_changed_and_sent_again(hnin, url, marks, school_admin):
    hnin("post", f"{url}submit/", marks(1, 2, 3))
    review_sheet(admin=school_admin, sheet_id=MarkSheet.objects.get().pk, status="returned", note="Check row 3")
    page = hnin("get", url)
    assert (page["locked"], page["review_note"]) == (False, "Check row 3")
    hnin("post", f"{url}submit/", marks(1, 2, 4, version=page["version"]))


def test_an_old_page_cannot_overwrite_newer_marks(hnin, url, marks):
    hnin("put", url, marks(1))
    hnin.refused("put", url, "marks_changed", 409, marks(2))
    hnin.refused("put", url, "marks_changed", 409, {"entries": []})
    assert saved(hnin, url)[0] == (1, False)


def test_a_student_of_another_class_or_school_refuses_the_whole_sheet(world, hnin, url, marks):
    for stranger in (world.in_b, world.far.student):
        data = marks(1, 2, 3)
        data["entries"].append({"student_id": stranger.pk, "mark": 1})
        hnin.refused("put", url, "roster_mismatch", data=data)
    assert not MarkEntry.objects.exists()


def test_the_list_is_who_was_enrolled_on_the_exam_day(world, hnin, url):
    Enrollment.objects.filter(student=world.students[0]).update(end_date=date(2026, 11, 30))  # after the exam
    Enrollment.objects.filter(student=world.students[1]).update(end_date=date(2026, 11, 20))  # before it
    assert {row["code"] for row in hnin("get", url)["students"]} == {"DPS-1", "DPS-3"}


def test_a_coming_exam_or_an_unpublished_one_takes_no_marks(hnin, make_paper, marks):
    future = make_paper(name="Finals", day=date(2026, 12, 20))
    hnin.refused("put", f"marks/{future.pk}/", "exam_not_held_yet", 409, marks(1))
    hidden = make_paper(name="Secret", published=False)
    hnin.refused("get", f"marks/{hidden.pk}/", "paper_not_assigned", 404)


def test_a_correction_waits_for_the_school_office(hnin, url, marks, school_admin):
    change = {"reason": "Added wrongly", "changes": marks(44)["entries"]}
    hnin.refused("post", f"{url}corrections/", "marks_not_submitted", 409, change)
    hnin("post", f"{url}submit/", marks(42, 1, "absent"))
    hnin.refused("post", f"{url}corrections/", "marks_invalid", data={**change, "changes": marks(51)["entries"]})
    sent = hnin("post", f"{url}corrections/", change, 201)
    hnin.refused("post", f"{url}corrections/", "correction_pending", 409, change)
    assert saved(hnin, url)[0] == (42, False)
    decide(admin=school_admin, request_id=sent["id"], approve=True)
    assert saved(hnin, url) == [(44, False), (1, False), (None, True)]


def test_colleagues_see_marks_only_after_they_are_published(world, hnin, min_, url, marks, school_admin):
    student = f"students/{world.students[0].pk}/"

    def subjects(client):
        return [row["subject"]["name"]["en"] for row in client("get", student)["marks"]]

    hnin("put", url, marks(1, 2, 3))
    assert (subjects(hnin), subjects(min_)) == ([], [])  # a draft
    hnin("post", f"{url}submit/", marks(1, 2, 3, version=1))
    assert (subjects(hnin), subjects(min_)) == (["Mathematics"], [])
    for status in ("approved", "published"):
        review_sheet(admin=school_admin, sheet_id=MarkSheet.objects.get().pk, status=status)
    assert subjects(min_) == ["Mathematics"]


def test_the_database_refuses_impossible_marks(world, paper):
    sheet = MarkSheet.objects.create(school=world.school, paper=paper, updated_by=world.hnin)
    for values in ({"mark": Decimal(-1)}, {"mark": Decimal(5), "absent": True}, {"mark": None}):
        with pytest.raises(IntegrityError), transaction.atomic():
            MarkEntry.objects.create(school=world.school, sheet=sheet, student=world.students[0], **values)


def test_the_exam_list_shows_teaching_and_duties(world, hnin, min_, paper):
    ExamDuty.objects.create(school=world.school, paper=paper, teacher=world.min, role="invigilator")
    [mine] = hnin("get", "exams/")["exams"][0]["papers"]
    [watched] = min_("get", "exams/")["exams"][0]["papers"]
    assert (mine["duty"], watched["duty"]) == (None, "invigilator")
    min_.refused("get", f"marks/{paper.pk}/", "paper_not_assigned", 404)  # watching gives no marks


def test_question_papers_are_sent_before_the_exam_by_its_teacher(world, hnin, min_, paper, make_paper):
    future = make_paper(name="Finals", day=date(2026, 12, 20))
    file = TeacherFile.objects.create(school=world.school, owner=world.hnin, name="paper.pdf", size=1)
    data = {"file_id": str(file.pk)}
    url = f"exams/papers/{future.pk}/question-paper/"
    min_.refused("post", url, "paper_not_assigned", 404, data)
    hnin.refused("post", f"exams/papers/{paper.pk}/question-paper/", "exam_already_held", 409, data)
    assert hnin("post", url, data, 201)["question_paper"]["name"] == "paper.pdf"
    exams = {exam["name"]["en"]: exam["papers"][0] for exam in hnin("get", "exams/")["exams"]}
    assert exams["Finals"]["question_paper"]["name"] == "paper.pdf"
    min_.refused("get", f"files/{file.pk}/", "not_found", 404)  # question papers stay secret
