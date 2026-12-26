from django.db import models

from apps.integration.models import ClassSection, SchoolOwned, StaffMember, Student, TimetableSlot


class AttendanceRegister(SchoolOwned):
    """One submitted register. Its existence means "submitted and locked"."""

    class_section = models.ForeignKey(ClassSection, models.PROTECT, related_name="+")
    date = models.DateField()
    # Empty when the school takes attendance once a day.
    slot = models.ForeignKey(TimetableSlot, models.PROTECT, null=True, blank=True, related_name="+")
    submitted_by = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["class_section", "date", "slot"],
                nulls_distinct=False,  # so two "whole day" registers also collide
                name="one_register_per_class_date_slot",
            )
        ]


class AttendanceEntry(SchoolOwned):
    STATUSES = ("present", "late", "absent", "excused")
    register = models.ForeignKey(AttendanceRegister, models.CASCADE, related_name="entries")
    student = models.ForeignKey(Student, models.PROTECT, related_name="+")
    status = models.CharField(max_length=8)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["register", "student"], name="one_entry_per_student"),
            models.CheckConstraint(
                condition=models.Q(status__in=("present", "late", "absent", "excused")),
                name="attendance_status_known",
            ),
        ]
