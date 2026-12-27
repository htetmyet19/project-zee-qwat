from django.conf import settings
from django.db import models

from apps.teacher_portal.models import SchoolOwned


class AttendanceRegister(SchoolOwned):
    """One class on one day. Its existence means "submitted and locked"."""

    section = models.ForeignKey("academics.Section", on_delete=models.PROTECT, related_name="+")
    date = models.DateField()
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["section", "date"], name="one_register_per_section_and_day"),
        ]


class AttendanceEntry(SchoolOwned):
    STATUSES = ("present", "late", "absent", "excused")
    register = models.ForeignKey(AttendanceRegister, on_delete=models.CASCADE, related_name="entries")
    student = models.ForeignKey("students.Student", on_delete=models.PROTECT, related_name="+")
    status = models.CharField(max_length=8)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["register", "student"], name="one_entry_per_student"),
            models.CheckConstraint(
                condition=models.Q(status__in=("present", "late", "absent", "excused")),
                name="attendance_status_known",
            ),
        ]
