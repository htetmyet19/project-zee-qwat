"""Who may use the portal, tenant isolation, and the dashboard."""

from django.core.files.base import ContentFile
from django.urls import get_resolver
from django.utils import timezone
from freezegun import freeze_time
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.assignments.models import Assignment, LearningResource
from apps.audit.models import AuditLog
from apps.examinations.models import ExamPaper
from apps.integration.models import Allocation, Notice, StaffMember, StoredFile, Term

from .base import API, NOW, TODAY, FacultyTestCase

READS = [
    "context/", "dashboard/", "profile/", "classes/", "timetable/", "requests/?kind=leave", "students/",
    "notices/", "events/", "notifications/", "leave/", "messages/", "messages/recipients/", "settings/",
    "settings/sessions/", "attendance/options/", "assignments/", "resources/", "exams/", "marks/",
]  # fmt: skip


@freeze_time(NOW)
class AccessTests(FacultyTestCase):
    def test_every_read_needs_a_signed_in_teacher(self):
        for path in READS:
            self.assertEqual(APIClient().get(API + path).status_code, 403, path)
            for email in ("admin@demo.zeeqwat.test", "student1@demo.zeeqwat.test", "super@zeeqwat.test"):
                self.assertEqual(self.sign_in(email).get(API + path).status_code, 403, (path, email))
            self.call("get", path)

    def test_every_faculty_url_ends_with_a_slash(self):
        def walk(patterns, prefix=""):
            for item in patterns:
                route = prefix + str(item.pattern)
                yield from walk(item.url_patterns, route) if hasattr(item, "url_patterns") else [route]

        routes = [route for route in walk(get_resolver().url_patterns) if route.startswith("api/teacher/")]
        self.assertGreater(len(routes), 25)
        self.assertEqual([route for route in routes if not route.endswith("/")], [])

    def test_unsafe_request_without_csrf_token_is_refused(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(User.objects.get(email="teacher1@demo.zeeqwat.test"))
        response = client.patch(f"{API}settings/", {"preferred_language": "my"}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_staff_who_left_or_have_no_record_are_refused(self):
        for email, code in (("teacher3", "access_revoked"), ("teacher4", "staff_record_missing")):
            client = self.sign_in(f"{email}@demo.zeeqwat.test")
            for path in READS:
                self.refused("get", path, code, 403, client=client)

    def test_deactivation_works_on_the_next_request(self):
        self.call("get", "dashboard/")
        StaffMember.objects.filter(staff_code="T-101").update(status="inactive")
        self.refused("get", "dashboard/", "access_revoked", 403)
        User.objects.filter(email="teacher1@demo.zeeqwat.test").update(is_active=False)
        self.assertEqual(self.teacher.get(f"{API}dashboard/").status_code, 403)

    def test_other_schools_records_are_404(self):
        north = self.sign_in("teacher1@north.zeeqwat.test")
        section, english = self.section(5, "A"), self.subject("English")
        student = self.students(section)[0]
        work = Assignment.objects.get(title="My weekend")
        resource = LearningResource.objects.get()
        paper = ExamPaper.objects.filter(class_section=section, subject=english).first()
        notice = Notice.objects.get(title="Bring your storybook tomorrow")
        file = StoredFile.objects.get()
        for method, path in (
            ("get", f"students/{student.pk}/"),
            ("post", f"students/{student.pk}/remarks/"),
            ("get", f"assignments/{work.pk}/"),
            ("put", f"assignments/{work.pk}/"),
            ("post", f"assignments/{work.pk}/publish/"),
            ("put", f"submissions/{work.submissions.first().pk}/grade/"),
            ("put", f"resources/{resource.pk}/"),
            ("delete", f"resources/{resource.pk}/"),
            ("get", f"marks/{paper.pk}/"),
            ("put", f"marks/{paper.pk}/"),
            ("post", f"marks/{paper.pk}/submit/"),
            ("post", f"marks/{paper.pk}/corrections/"),
            ("put", f"notices/{notice.pk}/"),
            ("get", f"files/{file.pk}/"),
        ):
            self.refused(method, path, "not_found", 404, data={}, client=north)
        self.refused(
            "get",
            f"attendance/register/?class_id={section.pk}&date={TODAY}",
            "class_not_assigned",
            404,
            client=north,
        )

    def test_unassigned_records_in_the_same_school_are_404_too(self):
        colleague = self.sign_in("teacher2@demo.zeeqwat.test")
        stranger = self.students(self.section(5, "B"))[0]
        paper = ExamPaper.objects.get(
            class_section=self.section(5, "A"), subject=self.subject("English"), max_mark=50
        )
        work = Assignment.objects.get(title="My weekend")
        self.refused("get", f"students/{stranger.pk}/", "student_not_assigned", 404, client=colleague)
        self.refused("get", f"marks/{paper.pk}/", "paper_not_assigned", 404, client=colleague)
        self.refused("get", f"assignments/{work.pk}/", "not_found", 404, client=colleague)

    def test_school_or_teacher_ids_in_the_request_change_nothing(self):
        north = User.objects.get(email="teacher1@north.zeeqwat.test")
        before = self.call("get", "classes/")
        after = self.call(
            "get", f"classes/?school={north.school_id}&school_id={north.school_id}&staff={north.pk}"
        )
        self.assertEqual(before, after)

    def test_reassignment_removes_access(self):
        section = self.section(5, "B")
        student = self.students(section)[0]
        self.call("get", f"students/{student.pk}/")
        Allocation.objects.filter(class_section=section).update(revoked_at=timezone.now())
        self.refused("get", f"students/{student.pk}/", "student_not_assigned", 404)
        self.assertNotIn("My weekend", [row["title"] for row in self.call("get", "assignments/")])
        self.assertEqual(self.call("get", "dashboard/")["counts"]["pending_grading"], 0)

    def test_past_term_shows_classes_but_not_rosters(self):
        old = Term.objects.get(name_en="First term")
        body = self.call("get", f"classes/?term_id={old.pk}")
        self.assertEqual([(row["grade"], row["students"]) for row in body["classes"]], [(4, None)])
        now = self.call("get", "classes/")
        self.assertEqual([len(row["students"]) for row in now["classes"]], [7, 8, 9])

    def test_private_file_is_only_for_teachers_of_that_class(self):
        file = StoredFile.objects.get()
        response = self.teacher.get(f"{API}files/{file.pk}/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("attachment", response["Content-Disposition"])
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertTrue(b"".join(response.streaming_content).startswith(b"%PDF-"))
        colleague = self.sign_in("teacher2@demo.zeeqwat.test")
        self.refused("get", f"files/{file.pk}/", "not_found", 404, client=colleague)

    def upload(self, name, content):
        return self.teacher.post(
            f"{API}files/",
            ContentFile(content).read(),
            content_type="application/octet-stream",
            headers={"Content-Disposition": f"attachment; filename*=utf-8''{name}"},
        )

    def test_upload_checks_content_not_just_the_name(self):
        good = self.upload("%E1%80%85%E1%80%AC.pdf", b"%PDF-1.4 demo")
        self.assertEqual((good.status_code, good.data["name"]), (201, "စာ.pdf"))
        for name, content in (("page.pdf", b"<html>"), ("run.exe", b"MZ"), ("a.svg", b"<svg/>")):
            bad = self.upload(name, content)
            self.assertEqual((bad.status_code, bad.data["fields"]), (400, {"file": "file_type_not_allowed"}))
        big = self.upload("big.pdf", b"%PDF-" + b"0" * (5 * 1024 * 1024))
        self.assertEqual(big.data["fields"], {"file": "file_too_large"})

    def test_audit_entries_carry_no_private_text(self):
        student = self.students(self.section(5, "A"))[0]
        self.call("post", f"students/{student.pk}/remarks/", {"text": "Very private remark"}, status=201)
        row = AuditLog.objects.get(action="remark.created")
        self.assertEqual((row.school.code, row.actor.email), ("demo", "teacher1@demo.zeeqwat.test"))
        self.assertNotIn("private", str(row.changes).lower())


@freeze_time(NOW)
class DashboardTests(FacultyTestCase):
    def test_numbers_match_the_destination_pages(self):
        body = self.call("get", "dashboard/")
        self.assertEqual([item["starts"] for item in body["lessons"]], ["09:00", "10:00", "13:00", "14:00"])
        self.assertEqual((body["focus"]["starts"], body["focus"]["when"]), ("09:00", "now"))
        work = self.call("get", "assignments/")
        self.assertEqual(body["counts"]["pending_grading"], sum(row["pending"] for row in work))
        self.assertEqual(body["counts"]["registers_total"], 3)
        self.assertEqual(body["counts"]["upcoming_classes"], 3)
        self.assertEqual([row["left"] for row in body["marks_to_enter"]], [2, 8])
        self.assertEqual(body["leave"]["status"], "approved")
        self.assertEqual(len(body["notices"]), 3)

    def test_day_without_classes(self):
        with freeze_time("2026-03-07 03:00:00"):  # Saturday
            body = self.call("get", "dashboard/", client=self.sign_in("teacher1@north.zeeqwat.test"))
        self.assertEqual(body["lessons"], [])
        self.assertEqual((body["focus"]["when"], body["focus"]["date"].isoformat()), ("later", "2026-03-09"))

    def test_evening_points_to_attendance_that_is_still_open(self):
        with freeze_time("2026-03-02 11:00:00"):  # 17:30 in Yangon
            body = self.call("get", "dashboard/", client=self.sign_in("teacher1@demo.zeeqwat.test"))
        self.assertEqual((body["focus"]["when"], body["focus"]["attendance"]), ("unfinished", "open"))

    def test_no_current_term(self):
        with freeze_time("2027-03-02 03:00:00"):
            body = self.call("get", "dashboard/", client=self.sign_in("teacher1@demo.zeeqwat.test"))
        self.assertEqual((body["has_term"], body["focus"], body["lessons"]), (False, None, []))
