"""The only data the Students module owns: requests a student sends to staff.

Official records (profile, enrollment, attendance, marks, invoices) belong to
other modules. A request asks for a change; it never makes the change itself.
"""

from django.conf import settings
from django.db import models
from django.db.models import F, Q


class RequestType(models.TextChoices):
    LEAVE = "leave", "Leave"
    ATTENDANCE_CORRECTION = "attendance_correction", "Attendance correction"
    DETAILS_CORRECTION = "details_correction", "Correction to student details"
    RESULT_QUERY = "result_query", "Question about exam marks"


class LeaveReason(models.TextChoices):
    """The usual reasons on a leave letter, so students can choose instead of typing."""

    SICK = "sick", "Sick"
    FAMILY = "family", "Family matter"
    RELIGIOUS = "religious", "Religious or donation ceremony"
    OTHER = "other", "Other"


class RequestStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"
    CANCELLED = "cancelled", "Cancelled"


class StudentRequest(models.Model):
    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="student_requests"
    )
    # The login account. Admin's future Student record links one-to-one to it,
    # so this key stays valid when that model arrives.
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="student_requests"
    )
    type = models.CharField(max_length=30, choices=RequestType.choices)
    # Leave: first and last day. Attendance correction: start_date is the day in question.
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    leave_reason = models.CharField(max_length=20, choices=LeaveReason.choices, blank=True)
    # The student's own statement. It is not the guardian's confirmation, which
    # needs the Parents module.
    guardian_informed = models.BooleanField(default=False)
    # The student's own words. Optional for leave, unless the reason is "other".
    reason = models.TextField(max_length=1000, blank=True)
    status = models.CharField(
        max_length=20, choices=RequestStatus.choices, default=RequestStatus.PENDING
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    review_note = models.TextField(max_length=1000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["student", "-created_at"]),
            models.Index(fields=["school", "status"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(end_date__isnull=True) | Q(end_date__gte=F("start_date")),
                name="student_request_dates_in_order",
            ),
            models.CheckConstraint(
                condition=~Q(type="leave")
                | Q(start_date__isnull=False, end_date__isnull=False),
                name="student_request_leave_has_dates",
            ),
            models.CheckConstraint(
                condition=(Q(type="leave") & ~Q(leave_reason=""))
                | (~Q(type="leave") & Q(leave_reason="")),
                name="student_request_leave_reason_only_for_leave",
            ),
        ]

    def __str__(self):
        return f"{self.type} #{self.pk} ({self.status})"
