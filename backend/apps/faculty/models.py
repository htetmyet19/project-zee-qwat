"""Minimal staff records that Payroll reads. The Faculty module owns and extends them."""
from django.db import models

from apps.common.models import Named


class Staff(Named):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    code = models.CharField(max_length=20)
    position_en = models.CharField(max_length=80)
    position_my = models.CharField(max_length=80)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]
        constraints = [models.UniqueConstraint(fields=["school", "code"], name="staff_code_per_school")]


class StaffAttendance(models.Model):
    """One row per person per month, approved by the Faculty module before payroll uses it."""

    staff = models.ForeignKey(Staff, models.PROTECT, related_name="attendance")
    month = models.DateField(help_text="First day of the month")
    working_days = models.PositiveSmallIntegerField()
    unpaid_leave_days = models.DecimalField(max_digits=4, decimal_places=1, default=0)
    approved = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["staff", "month"], name="one_attendance_per_month")]
