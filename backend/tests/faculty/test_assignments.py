from freezegun import freeze_time

from apps.assignments.models import Assignment, LearningResource, Submission
from apps.integration.models import StoredFile

from .base import NOW, FacultyTestCase


@freeze_time(NOW)
class AssignmentTests(FacultyTestCase):
    def values(self, **changes):
        return {
            "class_id": str(self.section(5, "A").pk),
            "subject_id": str(self.subject("English").pk),
            "title": "Verbs",
            "instructions": "Do page 3.",
            "due_at": "2026-03-05T16:00",
            "max_points": "၁၀",
            **changes,
        }

    def create(self, **changes):
        return self.call("post", "assignments/", self.values(**changes), status=201)

    def test_draft_then_publish(self):
        draft = self.create()
        self.assertEqual(
            (draft["status"], draft["due_at"], draft["max_points"]), ("draft", "2026-03-05T16:00", 10)
        )
        self.call("put", f"assignments/{draft['id']}/", self.values(title="Verbs 2"))
        self.assertEqual(self.call("post", f"assignments/{draft['id']}/publish/")["status"], "published")
        self.refused("post", f"assignments/{draft['id']}/publish/", "already_published", 409)
        self.refused("put", f"assignments/{draft['id']}/", "already_published", 409, self.values())
        self.assertEqual(len(self.call("get", f"assignments/{draft['id']}/")["students"]), 7)

    def test_validation_names_each_field(self):
        body = self.refused(
            "post", "assignments/", "validation_failed", data={"max_points": "x", "due_at": "soon"}
        )
        self.assertEqual(
            body["fields"],
            {
                "title": "required",
                "instructions": "required",
                "due_at": "invalid_date",
                "max_points": "invalid_number",
                "class_id": "required",
                "subject_id": "required",
            },
        )

    def test_only_assigned_class_and_subject_pairs(self):
        for changes in (
            {"class_id": str(self.section(6, "B").pk)},
            {"subject_id": str(self.subject("Maths").pk)},
            {"class_id": str(self.section(5, "B").pk), "subject_id": str(self.subject("Reading").pk)},
        ):
            self.refused("post", "assignments/", "subject_not_assigned", 404, self.values(**changes))

    def test_past_due_date_cannot_be_published(self):
        draft = self.create(due_at="2026-03-01T16:00")
        body = self.refused("post", f"assignments/{draft['id']}/publish/", "validation_failed")
        self.assertEqual(body["fields"], {"due_at": "due_in_past"})

    def test_drafts_are_private_to_their_author(self):
        from apps.integration.models import Allocation, StaffMember

        section, english = self.section(5, "A"), self.subject("English")
        colleague = StaffMember.objects.get(staff_code="T-102")
        Allocation.objects.create(
            school=section.school, staff=colleague, class_section=section, subject=english
        )
        client = self.sign_in("teacher2@demo.zeeqwat.test")
        draft = self.create()
        self.refused("get", f"assignments/{draft['id']}/", "not_found", 404, client=client)
        self.call("post", f"assignments/{draft['id']}/publish/")
        self.call("get", f"assignments/{draft['id']}/", client=client)

    def test_grade_then_return(self):
        work = Submission.objects.filter(status="submitted").first()
        url = f"submissions/{work.pk}/grade/"
        body = self.refused("put", url, "validation_failed", data={"points": 21, "return": True})
        self.assertEqual((body["fields"], body["params"]), ({"points": "above_maximum"}, {"max": 20}))
        pending = self.call("get", "dashboard/")["counts"]["pending_grading"]
        self.assertEqual(self.call("put", url, {"points": "၁၈", "feedback": "Good"})["status"], "submitted")
        self.assertEqual(self.call("get", "dashboard/")["counts"]["pending_grading"], pending)
        body = self.call("put", url, {"points": 0, "feedback": "Good", "return": True})
        self.assertEqual((body["status"], body["points"]), ("returned", 0))
        self.assertEqual(self.call("get", "dashboard/")["counts"]["pending_grading"], pending - 1)

    def test_cannot_attach_someone_elses_file(self):
        student_file = StoredFile.objects.get()
        body = self.refused(
            "post", "assignments/", "validation_failed", data=self.values(file_id=str(student_file.pk))
        )
        self.assertEqual(body["fields"], {"file_id": "file_not_found"})
        self.assertFalse(Assignment.objects.filter(title="Verbs").exists())


@freeze_time(NOW)
class ResourceTests(FacultyTestCase):
    def values(self, **changes):
        return {
            "class_id": str(self.section(5, "A").pk),
            "subject_id": str(self.subject("English").pk),
            "kind": "note",
            "title": "Notes",
            "body": "Text",
            "status": "draft",
            **changes,
        }

    def test_publish_update_and_archive(self):
        row = self.call("post", "resources/", self.values(), status=201)
        url = f"resources/{row['id']}/"
        self.assertEqual(self.call("put", url, self.values(status="published"))["status"], "published")
        self.assertEqual(self.call("delete", url)["status"], "archived")
        self.assertTrue(LearningResource.objects.filter(pk=row["id"]).exists())

    def test_only_approved_https_links(self):
        for url in (
            "http://wikipedia.org/a",
            "https://evil.example/wikipedia.org",
            "https://notwikipedia.org",
            "https://wikipedia.org@evil.example",
            "javascript:alert(1)",
            "https://[bad",
        ):
            body = self.refused(
                "post", "resources/", "validation_failed", data=self.values(kind="link", url=url)
            )
            self.assertEqual(body["fields"], {"url": "link_not_approved"}, url)
        link = "https://en.wikipedia.org/wiki/Verb"
        self.call("post", "resources/", self.values(kind="link", url=link), status=201)

    def test_worksheet_needs_a_file(self):
        body = self.refused("post", "resources/", "validation_failed", data=self.values(kind="worksheet"))
        self.assertEqual(body["fields"], {"file": "required"})
