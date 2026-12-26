"""STAND-IN TABLES for data that other modules own.

Schools, users, roles and the audit log already exist and are used as they are.
Faculty also needs staff records, rosters, timetables and an Admin inbox; Admin
owns those and has not built them yet. They live here, together, so
they can be replaced table by table without touching Faculty code:

  * Faculty code reads them only through `directory.py`.
  * Every ID is a UUID. Keep the UUIDs when the real tables arrive and only the
    foreign-key targets change.

Owner and expected replacement of every table: docs/faculty/phase-1.md.
"""

import uuid
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import models
from django.db.models import F, Q


def private_storage():
    """No public URL serves this folder; downloads go through a permission-checked view."""
    root = getattr(settings, "PRIVATE_MEDIA_ROOT", Path(settings.BASE_DIR) / "media" / "private")
    return FileSystemStorage(location=root, base_url=None)


class SchoolOwned(models.Model):
    """Every school-owned row carries school_id (tenant isolation)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")

    class Meta:
        abstract = True

    def __str__(self):
        return f"{self._meta.model_name}:{self.pk}"


# --- Admin: policies, staff, academics, students, timetable ------------------


class SchoolPolicy(models.Model):
    """Rules Admin decides and Faculty obeys. Belongs next to the shared School model."""

    school = models.OneToOneField(
        "schools.School", models.CASCADE, primary_key=True, related_name="faculty_policy"
    )
    timezone = models.CharField(max_length=40, default="Asia/Yangon")
    attendance_mode = models.CharField(
        max_length=6, choices=[("day", "day"), ("period", "period")], default="day"
    )
    question_papers_enabled = models.BooleanField(default=False)
    notices_need_approval = models.BooleanField(default=True)
    messages_need_review = models.BooleanField(default=True)
    leave_balance_enabled = models.BooleanField(default=False)
    past_term_rosters = models.BooleanField(default=False)
    approved_link_hosts = models.JSONField(default=list, blank=True)

    def __str__(self):
        return f"policy:{self.school_id}"


class StaffMember(SchoolOwned):
    """Teaching record for a shared User with the `faculty` role. Name, e-mail and phone stay on User."""

    ACTIVE, INACTIVE = "active", "inactive"
    user = models.OneToOneField(settings.AUTH_USER_MODEL, models.PROTECT, related_name="staff_member")
    staff_code = models.CharField(max_length=20)
    name_my = models.CharField(max_length=120, blank=True)
    address = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, default=ACTIVE)
    joined_on = models.DateField()
    can_submit_question_papers = models.BooleanField(default=False)
    can_draft_notices = models.BooleanField(default=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["school", "staff_code"], name="staff_code_per_school")]

    @property
    def name_en(self):
        return self.user.full_name


class NotificationPreference(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, models.CASCADE, primary_key=True, related_name="notification_preference"
    )
    decisions = models.BooleanField(default=True)
    notices = models.BooleanField(default=True)
    messages = models.BooleanField(default=True)

    def __str__(self):
        return f"notifications:{self.user_id}"


class Term(SchoolOwned):
    name_en = models.CharField(max_length=80)
    name_my = models.CharField(max_length=80)
    starts_on = models.DateField()
    ends_on = models.DateField()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(ends_on__gte=F("starts_on")), name="term_dates_in_order")
        ]


class ClassSection(SchoolOwned):
    term = models.ForeignKey(Term, models.PROTECT, related_name="classes")
    grade = models.PositiveSmallIntegerField()
    section = models.CharField(max_length=10)
    room = models.CharField(max_length=20, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["term", "grade", "section"], name="class_once_per_term")
        ]


class Subject(SchoolOwned):
    name_en = models.CharField(max_length=80)
    name_my = models.CharField(max_length=80)


class Allocation(SchoolOwned):
    """Admin says: this teacher teaches this subject to this class."""

    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="allocations")
    class_section = models.ForeignKey(ClassSection, models.PROTECT, related_name="allocations")
    subject = models.ForeignKey(Subject, models.PROTECT, related_name="+")
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["staff", "class_section", "subject"],
                condition=Q(revoked_at__isnull=True),
                name="one_active_allocation",
            )
        ]


class Student(SchoolOwned):
    code = models.CharField(max_length=20)
    name_en = models.CharField(max_length=120)
    name_my = models.CharField(max_length=120, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["school", "code"], name="student_code_per_school")]


class Enrollment(SchoolOwned):
    student = models.ForeignKey(Student, models.PROTECT, related_name="enrollments")
    class_section = models.ForeignKey(ClassSection, models.PROTECT, related_name="enrollments")
    joined_on = models.DateField()
    left_on = models.DateField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["student", "class_section"], name="enrolled_once_per_class")
        ]


class Guardian(SchoolOwned):
    student = models.ForeignKey(Student, models.PROTECT, related_name="guardians")
    name_en = models.CharField(max_length=120)
    name_my = models.CharField(max_length=120, blank=True)
    relation = models.CharField(max_length=20)  # mother | father | guardian
    contact_allowed = models.BooleanField(default=True)


class TimetableSlot(SchoolOwned):
    class_section = models.ForeignKey(ClassSection, models.PROTECT, related_name="slots")
    subject = models.ForeignKey(Subject, models.PROTECT, related_name="+")
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="slots")
    weekday = models.PositiveSmallIntegerField()  # 0 = Monday
    period_no = models.PositiveSmallIntegerField()
    starts = models.TimeField()
    ends = models.TimeField()
    room = models.CharField(max_length=20)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["class_section", "weekday", "period_no"], name="one_lesson_per_period"
            )
        ]


class Substitution(SchoolOwned):
    slot = models.ForeignKey(TimetableSlot, models.PROTECT, related_name="substitutions")
    date = models.DateField()
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="substitutions")
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["slot", "date"], name="one_substitute_per_lesson")]


# --- Admin: staff attendance, leave, notices, events ------------------------


class StaffAttendance(SchoolOwned):
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    date = models.DateField()
    status = models.CharField(max_length=10)  # present | late | absent | leave
    checked_in = models.TimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["staff", "date"], name="staff_attendance_once_a_day")]


class LeaveBalance(SchoolOwned):
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    leave_type = models.CharField(max_length=12)
    days_allowed = models.PositiveSmallIntegerField()
    days_used = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["staff", "leave_type"], name="one_balance_per_type")]


class Notice(SchoolOwned):
    """School notices from Admin, and class announcements written by teachers."""

    DRAFT, PENDING, PUBLISHED, REJECTED = "draft", "pending", "published", "rejected"
    class_section = models.ForeignKey(ClassSection, models.PROTECT, null=True, blank=True, related_name="+")
    author = models.ForeignKey(StaffMember, models.PROTECT, null=True, blank=True, related_name="+")
    title = models.CharField(max_length=160)
    title_my = models.CharField(max_length=160, blank=True)
    body = models.TextField()
    body_my = models.TextField(blank=True)
    status = models.CharField(max_length=10, default=DRAFT)
    decision_note = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    published_at = models.DateTimeField(null=True, blank=True)


class Event(SchoolOwned):
    title = models.CharField(max_length=160)
    title_my = models.CharField(max_length=160, blank=True)
    place = models.CharField(max_length=120, blank=True)
    place_my = models.CharField(max_length=120, blank=True)
    starts_on = models.DateField()
    ends_on = models.DateField()


class EventDuty(SchoolOwned):
    event = models.ForeignKey(Event, models.CASCADE, related_name="duties")
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    duty = models.CharField(max_length=160)
    duty_my = models.CharField(max_length=160, blank=True)


class Notification(SchoolOwned):
    """`code` is translated by the frontend. Never put private details in params."""

    staff = models.ForeignKey(StaffMember, models.CASCADE, related_name="+")
    code = models.CharField(max_length=60)
    params = models.JSONField(default=dict, blank=True)
    link = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)


# --- Shared: private files, the Admin inbox --------------------------


class StoredFile(SchoolOwned):
    owner = models.ForeignKey(StaffMember, models.PROTECT, null=True, blank=True, related_name="+")
    file = models.FileField(storage=private_storage, max_length=200)
    name = models.CharField(max_length=160)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)


class ReviewRequest(SchoolOwned):
    """Everything a teacher asks Admin to decide. Faculty creates rows; only Admin decides them."""

    PENDING, APPROVED, REJECTED = "pending", "approved", "rejected"
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    kind = models.CharField(max_length=30)
    target_id = models.UUIDField(null=True, blank=True)
    reason = models.TextField()
    payload = models.JSONField(default=dict, blank=True)
    file = models.ForeignKey(StoredFile, models.PROTECT, null=True, blank=True, related_name="+")
    status = models.CharField(max_length=10, default=PENDING)
    decision_note = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["school", "staff", "kind"])]
        constraints = [
            models.UniqueConstraint(
                fields=["kind", "target_id"],
                condition=Q(status="pending", kind__in=["attendance_correction", "marks_correction"]),
                name="one_open_correction_per_record",
            )
        ]


# --- Shared: student remarks and messages -----------------------------------


class StudentRemark(SchoolOwned):
    student = models.ForeignKey(Student, models.PROTECT, related_name="+")
    class_section = models.ForeignKey(ClassSection, models.PROTECT, related_name="+")
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)


class MessageThread(SchoolOwned):
    GUARDIAN, STUDENT, ADMIN = "guardian", "student", "admin"
    staff = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    channel = models.CharField(max_length=10)
    student = models.ForeignKey(Student, models.PROTECT, null=True, blank=True, related_name="+")
    guardian = models.ForeignKey(Guardian, models.PROTECT, null=True, blank=True, related_name="+")
    subject = models.CharField(max_length=160)
    updated_at = models.DateTimeField(auto_now=True)


class Message(SchoolOwned):
    PENDING, SENT, REJECTED = "pending", "sent", "rejected"
    thread = models.ForeignKey(MessageThread, models.CASCADE, related_name="messages")
    sender = models.CharField(max_length=10)  # teacher | guardian | student | admin
    body = models.TextField()
    status = models.CharField(max_length=10, default=SENT)
    created_at = models.DateTimeField(auto_now_add=True)
