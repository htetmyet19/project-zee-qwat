"""Requests, leave, notices, messages, exams and settings."""

import io

from django.core.management import CommandError, call_command
from django.test import override_settings
from freezegun import freeze_time

from apps.accounts.models import User
from apps.examinations.models import ExamPaper
from apps.integration.decisions import decide
from apps.integration.models import Guardian, Message, Notice, Notification, ReviewRequest, SchoolPolicy

from .base import NOW, FacultyTestCase


@freeze_time(NOW)
class RequestTests(FacultyTestCase):
    def ask(self, kind, **data):
        return self.call("post", "requests/", {"kind": kind, "reason": "Because", **data}, status=201)

    def test_contact_correction_applies_only_after_approval(self):
        sent = self.ask("contact_correction", phone="09 555 0199")
        self.assertEqual(self.call("get", "profile/")["phone"], "09 555 0100")
        decide(sent["id"], True)
        self.assertEqual(self.call("get", "profile/")["phone"], "09 555 0199")

    def test_double_click_creates_one_request(self):
        self.ask("allocation_change")
        self.refused(
            "post",
            "requests/",
            "request_already_sent",
            409,
            {"kind": "allocation_change", "reason": "Because"},
        )

    def test_schedule_change_only_for_my_lesson(self):
        lesson = self.call("get", "timetable/")["lessons"][0]
        self.ask("schedule_change", slot_id=str(lesson["slot_id"]), date="2026-03-02")
        other = self.call("get", "timetable/", client=self.sign_in("teacher2@demo.zeeqwat.test"))["lessons"][
            0
        ]
        data = {
            "kind": "schedule_change",
            "reason": "x",
            "slot_id": str(other["slot_id"]),
            "date": "2026-03-02",
        }
        self.refused("post", "requests/", "lesson_not_assigned", 404, data)

    def test_private_concerns_are_visible_to_their_author_only(self):
        student = str(self.students(self.section(5, "A"))[0].pk)
        self.ask("student_referral", student_id=student, category="wellbeing")
        self.ask("safeguarding", student_id=student)
        colleague = self.sign_in("teacher2@demo.zeeqwat.test")
        for kind in ("student_referral", "safeguarding"):
            self.assertEqual(len(self.call("get", f"requests/?kind={kind}")), 1)
            self.assertEqual(self.call("get", f"requests/?kind={kind}", client=colleague), [])
        self.assertEqual(self.call("get", f"students/{student}/", client=colleague)["referrals"], [])

    def test_leave_dates_overlap_and_cover(self):
        base = {"leave_type": "casual", "starts_on": "2026-03-20", "ends_on": "2026-03-21"}
        body = self.refused(
            "post",
            "requests/",
            "validation_failed",
            data={"kind": "leave", "reason": "x", **base, "ends_on": "2026-03-19"},
        )
        self.assertEqual(body["fields"], {"ends_on": "end_before_start"})
        sent = self.ask("leave", **base)
        self.refused("post", "requests/", "leave_overlaps", 409, {"kind": "leave", "reason": "again", **base})
        with override_settings(DEBUG=True):
            call_command(
                "dev_admin",
                "approve",
                sent["id"],
                substitute="teacher2@demo.zeeqwat.test",
                stdout=io.StringIO(),
            )
        row = next(
            item
            for item in self.call("get", "leave/")["requests"]
            if item["id"] == ReviewRequest.objects.get(pk=sent["id"]).pk
        )
        self.assertEqual({lesson["role"] for lesson in row["lessons"]}, {"covered"})
        self.assertEqual(len(row["lessons"]), 8)

    def test_admin_simulator_is_off_outside_development(self):
        for command in (("dev_admin", "list"), ("seed_faculty_demo",)):
            with self.assertRaises(CommandError):
                call_command(*command)


@freeze_time(NOW)
class CommunicationTests(FacultyTestCase):
    def test_notice_follows_the_schools_approval_policy(self):
        data = {"class_id": str(self.section(5, "A").pk), "title": "Trip", "body": "Bring lunch."}
        draft = self.call("post", "notices/", data, status=201)
        self.assertEqual(self.call("post", f"notices/{draft['id']}/submit/")["status"], "pending")
        self.refused("put", f"notices/{draft['id']}/", "already_submitted", 409, data)
        self.assertNotIn("Trip", [row["title"]["en"] for row in self.call("get", "notices/")["published"]])
        north = self.sign_in("teacher1@north.zeeqwat.test")
        data["class_id"] = str(self.section(7, "A").pk)
        draft = self.call("post", "notices/", data, north, 201)
        self.assertEqual(
            self.call("post", f"notices/{draft['id']}/submit/", client=north)["status"], "published"
        )

    def test_only_the_author_can_change_a_notice(self):
        notice = Notice.objects.get(title="Parent meeting on Saturday")
        self.refused("put", f"notices/{notice.pk}/", "not_found", 404, {})

    def test_guardian_message_checks_recipient_and_waits_for_review(self):
        section = self.section(5, "A")
        allowed = Guardian.objects.filter(
            student__enrollments__class_section=section, contact_allowed=True
        ).first()
        blocked = Guardian.objects.get(student__enrollments__class_section=section, contact_allowed=False)
        stranger = Guardian.objects.filter(student__enrollments__class_section=self.section(6, "B")).first()

        def data(guardian, student=None):
            return {
                "channel": "guardian",
                "student_id": str(student or guardian.student_id),
                "guardian_id": str(guardian.pk),
                "subject": "Reading",
                "body": "She reads well.",
            }

        thread = self.call("post", "messages/", data(allowed), status=201)
        self.assertEqual(thread["messages"][0]["status"], "pending")
        self.refused("post", "messages/", "recipient_not_allowed", 404, data(blocked))
        self.refused("post", "messages/", "student_not_assigned", 404, data(stranger))
        self.refused("post", "messages/", "recipient_not_allowed", 404, data(stranger, allowed.student_id))

    def test_admin_support_needs_no_review(self):
        data = {"channel": "admin", "subject": "Projector", "body": "Room 12 is broken."}
        thread = self.call("post", "messages/", data, status=201)
        self.assertEqual(thread["messages"][0]["status"], "sent")
        reply = self.call("post", f"messages/{thread['id']}/replies/", {"body": "Any news?"}, status=201)
        self.assertEqual(len(reply["messages"]), 2)
        self.assertEqual(Message.objects.filter(thread_id=thread["id"]).count(), 2)


@freeze_time(NOW)
class ExamAndSettingsTests(FacultyTestCase):
    def test_exam_schedule_shows_teaching_and_duties(self):
        exams = self.call("get", "exams/")["exams"]
        duties = [paper["duty"] for exam in exams for paper in exam["papers"] if not paper["teaching"]]
        self.assertEqual(duties, ["invigilator"])

    def test_question_paper_needs_policy_and_permission(self):
        paper = ExamPaper.objects.get(class_section=self.section(5, "A"), date="2026-03-14")
        upload = self.teacher.post(
            "/api/teacher/files/",
            b"%PDF-1.4",
            content_type="application/octet-stream",
            headers={"Content-Disposition": "attachment; filename=paper.pdf"},
        )
        url, data = f"exams/papers/{paper.pk}/question-paper/", {"file_id": str(upload.data["id"])}
        SchoolPolicy.objects.filter(school__code="demo").update(question_papers_enabled=False)
        self.refused("post", url, "question_papers_not_allowed", 403, data)
        SchoolPolicy.objects.filter(school__code="demo").update(question_papers_enabled=True)
        self.assertEqual(self.call("post", url, data, status=201)["question_paper"]["name"], "paper.pdf")

    def test_settings_are_saved_and_obeyed(self):
        data = {"preferred_language": "my", "notifications": {"decisions": False}}
        self.assertFalse(self.call("patch", "settings/", data)["notifications"]["decisions"])
        self.assertEqual(self.teacher.get("/api/auth/me/").data["preferred_language"], "my")
        self.refused("patch", "settings/", "validation_failed", data={"preferred_language": "th"})
        before = Notification.objects.count()
        sent = self.call("post", "requests/", {"kind": "allocation_change", "reason": "x"}, status=201)
        decide(sent["id"], True)
        self.assertEqual(Notification.objects.count(), before)

    def test_password_change_ends_other_sessions(self):
        elsewhere = self.sign_in("teacher1@demo.zeeqwat.test")
        url, old = "settings/password/", "Demo-pass-2026"
        body = self.refused(
            "post", url, "validation_failed", data={"current_password": "no", "new_password": "x"}
        )
        self.assertEqual(body["fields"], {"current_password": "password_wrong"})
        body = self.refused(
            "post", url, "validation_failed", data={"current_password": old, "new_password": "123"}
        )
        self.assertEqual(body["fields"], {"new_password": "password_too_short"})
        self.call("post", url, {"current_password": old, "new_password": "Padauk-tree-77"}, status=204)
        self.call("get", "dashboard/")
        self.assertEqual(elsewhere.get("/api/teacher/dashboard/").status_code, 403)
        self.assertTrue(User.objects.get(email="teacher1@demo.zeeqwat.test").check_password("Padauk-tree-77"))

    def test_sign_out_everywhere_else(self):
        elsewhere = self.sign_in("teacher1@demo.zeeqwat.test")
        colleague = self.sign_in("teacher2@demo.zeeqwat.test")
        self.assertEqual(self.call("delete", "settings/sessions/"), {"ended": 1})
        self.assertEqual(elsewhere.get("/api/teacher/dashboard/").status_code, 403)
        self.call("get", "dashboard/")
        self.call("get", "dashboard/", client=colleague)
