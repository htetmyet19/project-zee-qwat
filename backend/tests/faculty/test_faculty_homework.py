from datetime import timedelta

import pytest
from django.utils import timezone

from apps.assignments.models import Assignment, LearningResource, Submission
from apps.audit.models import AuditLog
from apps.students.models import Enrollment
from apps.teacher_portal.models import TeacherFile


@pytest.fixture
def values(world):
    def make(**changes):
        return {
            "class_id": str(world.a.pk),
            "subject_id": str(world.maths.pk),
            "title": "Fractions",
            "instructions": "Do page 3.",
            "due_at": "2026-12-04T16:00",
            "max_points": "၁၀",
            **changes,
        }

    return make


@pytest.fixture
def handed_in(world, hnin, values):
    """Published homework that one student has handed in."""
    row = hnin("post", "assignments/", values(), 201)
    hnin("post", f"assignments/{row['id']}/publish/")
    return Submission.objects.create(
        school=world.school, assignment_id=row["id"], student=world.students[0], submitted_at=timezone.now()
    )


def test_draft_then_publish(hnin, values):
    draft = hnin("post", "assignments/", values(), 201)
    assert (draft["status"], draft["due_at"], draft["max_points"]) == ("draft", "2026-12-04T16:00", 10)
    url = f"assignments/{draft['id']}/"
    hnin("put", url, values(title="Fractions 2"))
    assert hnin("post", f"{url}publish/")["status"] == "published"
    hnin.refused("post", f"{url}publish/", "already_published", 409)
    hnin.refused("put", url, "already_published", 409, values())
    assert len(hnin("get", url)["students"]) == 3
    assert AuditLog.objects.get().changes == {"section": [None, "Grade 5 A"], "subject": [None, "Mathematics"]}


def test_every_wrong_field_is_named(hnin):
    body = hnin.refused("post", "assignments/", "validation_failed", data={"max_points": "x", "due_at": "soon"})
    assert body["fields"] == {
        "title": "required",
        "instructions": "required",
        "due_at": "invalid_date",
        "max_points": "invalid_number",
        "class_id": "required",
        "subject_id": "required",
    }


def test_only_a_class_and_subject_the_teacher_teaches(world, hnin, values):
    for changes in ({"subject_id": world.english.pk}, {"class_id": world.c.pk}):
        hnin.refused("post", "assignments/", "subject_not_assigned", 404, values(**changes))


def test_a_past_due_date_cannot_be_published(hnin, values):
    draft = hnin("post", "assignments/", values(due_at="2026-12-01T16:00"), 201)
    body = hnin.refused("post", f"assignments/{draft['id']}/publish/", "validation_failed")
    assert body["fields"] == {"due_at": "due_in_past"}


def test_a_draft_is_seen_only_by_its_author(world, hnin, min_, values):
    draft = hnin("post", "assignments/", values(), 201)
    from apps.academics.models import TeachingAssignment

    TeachingAssignment.objects.filter(section=world.a, subject=world.maths).update(teacher=world.min)
    min_.refused("get", f"assignments/{draft['id']}/", "not_found", 404)


def test_check_then_return(hnin, handed_in):
    url = f"submissions/{handed_in.pk}/grade/"
    body = hnin.refused("put", url, "validation_failed", data={"points": 11, "return": True})
    assert (body["fields"], body["params"]) == ({"points": "above_maximum"}, {"max": 10})
    assert hnin("put", url, {"points": "၈", "feedback": "Good"})["status"] == "submitted"
    assert hnin("get", "dashboard/")["homework_to_check"] == 1  # a saved score is not returned yet
    returned = hnin("put", url, {"points": 0, "feedback": "Good", "return": True})
    assert (returned["status"], returned["points"]) == ("returned", 0)
    assert hnin("get", "dashboard/")["homework_to_check"] == 0
    hnin.refused("put", url, "already_returned", 409, {"points": 5})
    record = hnin("get", f"students/{handed_in.student_id}/")
    assert [(row["title"], row["points"]) for row in record["assignments"]] == [("Fractions", 0)]
    assert AuditLog.objects.filter(action="submission.returned").count() == 1


def test_work_of_a_student_who_left_can_still_be_checked(hnin, handed_in):
    Enrollment.objects.filter(student=handed_in.student_id).update(end_date=timezone.localdate() - timedelta(days=1))
    page = hnin("get", f"assignments/{handed_in.assignment_id}/")
    assert [row["submission"]["id"] for row in page["students"] if row["submission"]] == [str(handed_in.pk)]


def test_a_colleagues_file_cannot_be_attached(world, hnin, values):
    file = TeacherFile.objects.create(school=world.school, owner=world.min, name="a.pdf", size=1)
    body = hnin.refused("post", "assignments/", "validation_failed", data=values(file_id=str(file.pk)))
    assert body["fields"] == {"file_id": "file_not_found"}
    assert not Assignment.objects.exists()


def note(values, **changes):
    return values(kind="note", body="Text", status="draft", **changes)


def test_teaching_files_publish_update_and_archive(hnin, values):
    row = hnin("post", "resources/", note(values), 201)
    url = f"resources/{row['id']}/"
    assert hnin("put", url, note(values) | {"status": "published"})["status"] == "published"
    assert hnin("delete", url)["status"] == "archived"
    assert LearningResource.objects.filter(pk=row["id"]).exists()  # nothing is erased


@pytest.mark.parametrize(
    "url",
    [
        "http://wikipedia.org/a",
        "https://evil.example/wikipedia.org",
        "https://notwikipedia.org",
        "https://wikipedia.org@evil.example",
        "javascript:alert(1)",
        "https://[bad",
    ],
)
def test_other_links_are_refused(url, hnin, values):
    data = note(values) | {"kind": "link", "url": url}
    assert hnin.refused("post", "resources/", "validation_failed", data=data)["fields"] == {
        "url": "link_not_approved"
    }


def test_an_approved_link_and_a_worksheet_without_a_file(hnin, values):
    hnin("post", "resources/", note(values) | {"kind": "link", "url": "https://en.wikipedia.org/wiki/Verb"}, 201)
    body = hnin.refused("post", "resources/", "validation_failed", data=note(values) | {"kind": "worksheet"})
    assert body["fields"] == {"file": "required"}
