from unittest import mock

from django.db import IntegrityError, transaction
from freezegun import freeze_time

from apps.attendance import services
from apps.attendance.models import AttendanceEntry, AttendanceRegister
from apps.audit.models import AuditLog
from apps.integration.decisions import decide
from apps.integration.models import Notification, ReviewRequest, Substitution, TimetableSlot

from .base import NOW, TODAY, FacultyTestCase


@freeze_time(NOW)
class AttendanceTests(FacultyTestCase):
    def setUp(self):
        super().setUp()
        self.c5a = self.section(5, "A")
        self.roster = self.students(self.c5a)

    def payload(self, section=None, status="present", **extra):
        students = self.students(section) if section else self.roster
        return {
            "class_id": str((section or self.c5a).pk),
            "date": TODAY,
            "entries": [{"student_id": str(row.pk), "status": status} for row in students],
            **extra,
        }

    def submit(self, **extra):
        return self.call("post", "attendance/register/", self.payload(**extra), status=201)["register"]

    def registers_today(self):
        return AttendanceRegister.objects.filter(date=TODAY).count()

    def test_new_register_starts_unmarked_then_persists_and_locks(self):
        url = f"attendance/register/?class_id={self.c5a.pk}&date={TODAY}"
        self.assertIsNone(self.call("get", url)["register"])
        data = self.payload()
        for entry, status in zip(data["entries"], ("late", "absent", "excused"), strict=False):
            entry["status"] = status
        self.call("post", "attendance/register/", data, status=201)
        saved = self.call("get", url)["register"]["entries"]
        self.assertEqual(saved, {row["student_id"]: row["status"] for row in data["entries"]})
        self.assertEqual(self.call("get", "dashboard/")["focus"]["attendance"], "submitted")
        self.refused("post", "attendance/register/", "register_exists", 409, self.payload(status="absent"))
        self.assertEqual(AttendanceEntry.objects.filter(register__date=TODAY, status="present").count(), 4)
        self.assertTrue(AuditLog.objects.filter(action="attendance.submitted").exists())

    def test_incomplete_register_names_the_missing_students_and_saves_nothing(self):
        data = self.payload()
        missing = data["entries"].pop()
        body = self.refused("post", "attendance/register/", "attendance_incomplete", data=data)
        self.assertEqual(list(body["fields"]), [missing["student_id"]])
        self.assertEqual(self.registers_today(), 0)

    def test_mixed_duplicate_or_foreign_rosters_are_rejected_whole(self):
        stranger = str(self.students(self.section(5, "B"))[0].pk)
        foreign = str(self.students(self.section(7, "A"))[0].pk)
        good = self.payload()["entries"]
        for extra in (
            {"student_id": stranger, "status": "present"},
            {"student_id": foreign, "status": "present"},
            good[0],
            "nonsense",
        ):
            data = self.payload(entries=[*good, extra])
            self.refused("post", "attendance/register/", "roster_mismatch", data=data)
        self.assertEqual(self.registers_today(), 0)

    def test_simultaneous_submit_hits_the_database_constraint(self):
        self.submit()
        # The second request passed the "already exists?" check before the first one was saved.
        with mock.patch.object(services, "find_register", return_value=None):
            self.refused("post", "attendance/register/", "register_exists", 409, self.payload())
        self.assertEqual(self.registers_today(), 1)

    def test_failure_while_saving_rolls_everything_back(self):
        with (
            mock.patch.object(AttendanceEntry.objects, "bulk_create", side_effect=RuntimeError),
            self.assertRaises(RuntimeError),
        ):
            self.submit()
        self.assertEqual(self.registers_today(), 0)

    def test_database_refuses_duplicate_whole_day_registers(self):
        values = {
            "school": self.c5a.school,
            "class_section": self.c5a,
            "date": TODAY,
            "submitted_by": self.staff(),
        }
        AttendanceRegister.objects.create(**values)
        with self.assertRaises(IntegrityError), transaction.atomic():
            AttendanceRegister.objects.create(**values)

    def staff(self):
        return TimetableSlot.objects.filter(class_section=self.c5a).first().staff

    def test_dates_and_classes_are_checked(self):
        for changes, code, status in (
            ({"date": "2026-03-03"}, "attendance_future_date", 400),
            ({"date": "2025-01-01"}, "attendance_outside_term", 400),
            ({"class_id": str(self.section(6, "B").pk)}, "class_not_assigned", 404),
            ({"class_id": str(self.section(4, "A").pk)}, "class_not_assigned", 404),
            ({"date": "not a date"}, "validation_failed", 400),
        ):
            self.refused("post", "attendance/register/", code, status, self.payload(**changes))

    def test_correction_keeps_the_original_until_admin_approves(self):
        register = self.submit()
        student = str(self.roster[0].pk)
        url = f"attendance/registers/{register['id']}/corrections/"
        change = {"reason": "Came at 9:20", "changes": [{"student_id": student, "status": "late"}]}
        self.refused("post", url, "validation_failed", data={**change, "reason": " "})
        same = [{"student_id": student, "status": "present"}]
        self.refused("post", url, "no_changes", data={**change, "changes": same})
        sent = self.call("post", url, change, status=201)
        self.refused("post", url, "correction_pending", 409, change)

        entry = AttendanceEntry.objects.get(register_id=register["id"], student_id=student)
        self.assertEqual(entry.status, "present")
        decide(sent["id"], True, "Checked with the gate")
        entry.refresh_from_db()
        self.assertEqual(entry.status, "late")
        row = ReviewRequest.objects.get(pk=sent["id"])
        self.assertEqual(row.payload["changes"][0]["from"], "present")
        self.assertTrue(Notification.objects.filter(code="request_approved").exists())

    def test_rejected_correction_changes_nothing(self):
        register = self.submit()
        student = str(self.roster[0].pk)
        change = {"reason": "Mistake", "changes": [{"student_id": student, "status": "absent"}]}
        sent = self.call("post", f"attendance/registers/{register['id']}/corrections/", change, status=201)
        decide(sent["id"], False, "No")
        self.assertEqual(
            AttendanceEntry.objects.get(register_id=register["id"], student_id=student).status, "present"
        )

    def test_other_schools_register_is_404(self):
        register = self.submit()
        self.refused(
            "post",
            f"attendance/registers/{register['id']}/corrections/",
            "not_found",
            404,
            {"reason": "x", "changes": []},
            self.sign_in("teacher1@north.zeeqwat.test"),
        )

    def test_period_school_needs_the_right_lesson(self):
        north = self.sign_in("teacher1@north.zeeqwat.test")
        c7a = self.section(7, "A")
        first, third = TimetableSlot.objects.filter(class_section=c7a, weekday=0).order_by("period_no")
        data = self.payload(section=c7a)
        body = self.refused("post", "attendance/register/", "validation_failed", data=data, client=north)
        self.assertEqual(body["fields"], {"slot_id": "required"})
        for slot in (first, third):
            self.call("post", "attendance/register/", {**data, "slot_id": str(slot.pk)}, north, 201)
        self.refused(
            "post", "attendance/register/", "register_exists", 409, {**data, "slot_id": str(first.pk)}, north
        )
        tuesday = TimetableSlot.objects.filter(class_section=c7a, weekday=1).first()
        self.refused(
            "post",
            "attendance/register/",
            "no_class_that_day",
            400,
            {**data, "slot_id": str(tuesday.pk)},
            north,
        )

    def test_substitute_gets_the_class_only_on_that_day(self):
        c6b = self.section(6, "B")
        cover = Substitution.objects.get(slot__class_section=c6b)
        self.assertEqual(cover.date.isoformat(), "2026-03-03")
        with freeze_time("2026-03-03 03:00:00"):
            client = self.sign_in("teacher1@demo.zeeqwat.test")
            data = self.payload(section=c6b, date="2026-03-03")
            self.call("post", "attendance/register/", data, client, 201)
        self.refused("post", "attendance/register/", "class_not_assigned", 404, self.payload(section=c6b))

    def test_summary_counts_each_status(self):
        body = self.call("get", f"attendance/summary/?class_id={self.c5a.pk}")
        self.assertEqual({sum(row["totals"].values()) for row in body["students"]}, {14})
