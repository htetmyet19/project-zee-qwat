from decimal import Decimal

from django.db import IntegrityError, transaction
from freezegun import freeze_time

from apps.examinations.models import ExamPaper, MarkEntry, MarkSheet
from apps.examinations.services import admin_move_sheet
from apps.integration.decisions import decide
from apps.integration.errors import ApiError

from .base import NOW, FacultyTestCase


@freeze_time(NOW)
class MarksTests(FacultyTestCase):
    def setUp(self):
        super().setUp()
        english = self.subject("English")
        self.paper = ExamPaper.objects.get(class_section=self.section(5, "A"), subject=english, max_mark=50)
        self.other = ExamPaper.objects.get(class_section=self.section(5, "B"), subject=english, max_mark=40)
        self.roster = self.students(self.section(5, "A"))
        self.url = f"marks/{self.paper.pk}/"

    def entries(self, *marks, roster=None):
        return [
            {
                "student_id": str(student.pk),
                "mark": None if mark == "absent" else mark,
                "absent": mark == "absent",
            }
            for student, mark in zip(roster or self.roster, marks, strict=False)
        ]

    def full(self, version=1, **changes):
        return {"version": version, "entries": self.entries(42, 38, 0, "absent", 50, 40, 33), **changes}

    def saved(self):
        return [(row["mark"], row["absent"]) for row in self.call("get", self.url)["students"]]

    def test_rules_come_from_the_exam(self):
        self.assertEqual(self.call("get", self.url)["paper"]["max_mark"], 50)
        self.assertEqual(self.call("get", f"marks/{self.other.pk}/")["paper"]["max_mark"], 40)

    def test_draft_keeps_blank_zero_and_absent_apart(self):
        data = {"version": 1, "entries": self.entries(0, "", "absent", 12)}
        self.call("put", self.url, data)
        self.assertEqual(self.saved()[:4], [(0, False), (None, False), (None, True), (12, False)])
        self.assertEqual(MarkEntry.objects.filter(sheet__paper=self.paper).count(), 3)

    def test_myanmar_digits_are_stored_as_numbers(self):
        self.call("put", self.url, {"version": 1, "entries": self.entries("၄၅", " 07 ")})
        self.assertEqual(self.saved()[:2], [(45, False), (7, False)])

    def test_all_bad_rows_are_reported_and_nothing_is_saved(self):
        before = self.saved()
        entries = self.entries(51, -1, "12a", "7.5", 10)
        entries.append({"student_id": str(self.roster[5].pk), "mark": 5, "absent": True})
        body = self.refused("put", self.url, "marks_invalid", data={"version": 1, "entries": entries})
        self.assertEqual(
            list(body["fields"].values()),
            ["above_maximum", "invalid_number", "invalid_number", "invalid_number", "absent_with_mark"],
        )
        self.assertEqual(body["params"], {"max": 50})
        self.assertEqual(self.saved(), before)

    def test_half_marks_only_where_the_exam_allows_them(self):
        roster = self.students(self.section(5, "B"))
        data = {"version": 0, "entries": self.entries("7.5", roster=roster)}
        body = self.call("put", f"marks/{self.other.pk}/", data)
        self.assertEqual(body["students"][0]["mark"], 7.5)

    def test_submit_needs_every_student(self):
        data = {"version": 1, "entries": self.entries(42, "", 0, "absent", 1, 2, 3)}
        body = self.refused("post", f"{self.url}submit/", "marks_invalid", data=data)
        self.assertEqual(body["fields"], {str(self.roster[1].pk): "required"})

    def test_submit_locks_and_only_admin_approves_and_publishes(self):
        body = self.call("post", f"{self.url}submit/", self.full())
        self.assertEqual((body["status"], body["locked"]), ("submitted", True))
        self.refused("put", self.url, "marks_locked", 409, self.full(version=2))
        self.refused("post", f"{self.url}submit/", "marks_locked", 409, self.full(version=2))
        for word in ("approve", "publish"):
            self.assertEqual(self.teacher.post(f"/api/teacher/{self.url}{word}/").status_code, 404)
        sheet = MarkSheet.objects.get(paper=self.paper)
        with self.assertRaises(ApiError):
            admin_move_sheet(sheet.pk, "published")  # must be approved first
        admin_move_sheet(sheet.pk, "approved")
        admin_move_sheet(sheet.pk, "published")
        self.assertEqual(self.call("get", self.url)["status"], "published")

    def test_returned_sheet_can_be_edited_again(self):
        self.call("post", f"{self.url}submit/", self.full())
        admin_move_sheet(MarkSheet.objects.get(paper=self.paper).pk, "returned", "Check row 3")
        body = self.call("get", self.url)
        self.assertEqual((body["locked"], body["review_note"]), (False, "Check row 3"))
        self.call("post", f"{self.url}submit/", self.full(version=body["version"]))

    def test_old_version_cannot_overwrite_newer_marks(self):
        self.call("put", self.url, self.full())
        self.refused("put", self.url, "marks_changed", 409, self.full(version=1))

    def test_foreign_student_rejects_the_whole_sheet(self):
        before = self.saved()
        data = self.full()
        data["entries"].append({"student_id": str(self.students(self.section(7, "A"))[0].pk), "mark": 1})
        self.refused("put", self.url, "roster_mismatch", data=data)
        self.assertEqual(self.saved(), before)

    def test_future_exam_has_no_marks_yet(self):
        future = ExamPaper.objects.get(class_section=self.section(5, "A"), max_mark=100, date="2026-03-14")
        self.refused("put", f"marks/{future.pk}/", "exam_not_held_yet", 409, self.full(version=0))

    def test_correction_waits_for_admin(self):
        url = f"{self.url}corrections/"
        change = {"reason": "Added wrongly", "changes": self.entries(44)}
        self.refused("post", url, "marks_not_submitted", 409, change)
        self.call("post", f"{self.url}submit/", self.full())
        self.refused("post", url, "marks_invalid", data={**change, "changes": self.entries(51)})
        sent = self.call("post", url, change, status=201)
        self.refused("post", url, "correction_pending", 409, change)
        self.assertEqual(self.saved()[0], (42, False))
        decide(sent["id"], True)
        self.assertEqual(self.saved()[0], (44, False))

    def test_drafts_stay_hidden_from_progress(self):
        student = self.roster[0]
        colleague = self.sign_in("teacher2@demo.zeeqwat.test")

        def subjects(client):
            body = self.call("get", f"students/{student.pk}/", client=client)
            return sorted(row["subject"]["name"]["en"] for row in body["marks"])

        self.assertEqual(subjects(self.teacher), ["Maths"])  # maths is published, my English is a draft
        self.call("post", f"{self.url}submit/", self.full())
        self.assertEqual(subjects(self.teacher), ["English", "Maths"])
        self.assertEqual(subjects(colleague), ["Maths"])  # not published, so not visible to others

    def test_database_refuses_impossible_marks(self):
        sheet = MarkSheet.objects.get(paper=self.paper)
        student = self.students(self.section(5, "B"))[0]
        for values in (
            {"mark": Decimal(-1)},
            {"mark": Decimal(5), "absent": True},
            {"mark": None, "absent": False},
        ):
            with self.assertRaises(IntegrityError), transaction.atomic():
                MarkEntry.objects.create(school=sheet.school, sheet=sheet, student=student, **values)
