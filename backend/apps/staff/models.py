"""Staff records, their daily attendance marks and the months whose marks are closed.

Every row belongs to one school. A staff member may be linked to one login
(``user``); unlinking keeps the record. The rules a database constraint can't
express (marks inside the person's employment, no marks in a closed month, a
new mark needs an active person) live in ``services.py``, behind a lock on the
school row.
"""

from datetime import date

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class StaffType(models.TextChoices):
    TEACHING = "teaching", "Teaching"
    NON_TEACHING = "non_teaching", "Non-teaching"


class MarkStatus(models.TextChoices):
    PRESENT = "present"
    LATE = "late"
    ABSENT = "absent"
    LEAVE = "leave", "On leave"


class StaffMember(models.Model):
    """One person on the school's staff, teaching or not.

    ``left_on`` is the last working day, or null while the person is on staff.
    Leaving and deactivating are separate, as for students.
    """

    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="staff_members"
    )
    staff_code = models.CharField(max_length=20)
    full_name = models.CharField(max_length=150)
    name_my = models.CharField(max_length=150, blank=True, default="")
    position = models.CharField(max_length=100)
    position_my = models.CharField(max_length=150, blank=True, default="")
    staff_type = models.CharField(max_length=20, choices=StaffType.choices)
    joined_on = models.DateField()
    left_on = models.DateField(null=True, blank=True)
    phone = models.CharField(max_length=30)
    email = models.EmailField(blank=True, default="")
    address = models.CharField(max_length=300, blank=True, default="")
    is_active = models.BooleanField(default=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="staff_record",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "staff member"
        ordering = ["full_name", "staff_code"]
        constraints = [
            models.UniqueConstraint(
                fields=["school", "staff_code"], name="staff_code_unique_per_school"
            ),
            models.CheckConstraint(
                condition=Q(left_on__isnull=True) | Q(left_on__gte=F("joined_on")),
                name="staff_left_not_before_joined",
            ),
        ]

    def __str__(self):
        return f"{self.full_name} ({self.staff_code})"

    def status_on(self, day: date) -> str:
        """``inactive`` if deactivated; else ``left`` after the last working day; else ``active``."""
        if not self.is_active:
            return "inactive"
        if self.left_on is not None and self.left_on < day:
            return "left"
        return "active"

    def employed_on(self, day: date) -> bool:
        """True from ``joined_on`` to ``left_on``, both inclusive (no ``left_on``: no end)."""
        return self.joined_on <= day and (self.left_on is None or day <= self.left_on)


class StaffAttendance(models.Model):
    """One staff member's mark for one day. No row means not marked."""

    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="staff_attendance"
    )
    staff = models.ForeignKey(StaffMember, on_delete=models.PROTECT, related_name="attendance")
    date = models.DateField()
    status = models.CharField(max_length=10, choices=MarkStatus.choices)
    note = models.CharField(max_length=200, blank=True, default="")
    marked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = verbose_name_plural = "staff attendance"
        ordering = ["-date"]
        constraints = [
            models.UniqueConstraint(fields=["staff", "date"], name="one_mark_per_staff_per_day"),
        ]
        indexes = [
            models.Index(fields=["school", "date"], name="staff_attendance_school_date"),
        ]

    def __str__(self):
        return f"{self.staff} {self.date.isoformat()} {self.status}"


class AttendanceMonthClose(models.Model):
    """A row exists only for a closed month. A closed month is never reopened."""

    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="attendance_month_closes"
    )
    year = models.PositiveSmallIntegerField()
    month = models.PositiveSmallIntegerField()
    closed_at = models.DateTimeField(default=timezone.now)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )

    class Meta:
        verbose_name = "closed attendance month"
        ordering = ["-year", "-month"]
        constraints = [
            models.UniqueConstraint(
                fields=["school", "year", "month"], name="one_close_per_school_month"
            ),
            models.CheckConstraint(
                condition=Q(month__gte=1, month__lte=12), name="month_close_month_range"
            ),
        ]

    def __str__(self):
        return f"{self.school} {self.year}-{self.month:02d}"
