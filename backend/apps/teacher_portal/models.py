"""What the Faculty module owns besides attendance, homework and exam marks.

Teachers are shared ``User`` accounts. Classes, subjects, terms and students
belong to Admin (``apps.academics``, ``apps.students``); Faculty reads them only
through ``directory.py``.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q


class SchoolOwned(models.Model):
    """The base of every Faculty table: each row belongs to one school."""

    school = models.ForeignKey("schools.School", on_delete=models.PROTECT, related_name="+")

    class Meta:
        abstract = True

    def __str__(self):
        return f"{self._meta.model_name}:{self.pk}"


class TeacherFile(SchoolOwned):
    """A private upload. Until the team has shared file storage, Faculty keeps its own.

    Only ``files.py`` creates rows, and only the permission-checked view serves them.
    """

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    file = models.FileField(upload_to="faculty/%Y/%m", max_length=200)
    name = models.CharField(max_length=160)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)


class ReviewRequest(SchoolOwned):
    """Something a teacher asks the school office to decide.

    Teachers only create rows. ``decisions.py`` decides them, for Admin's future inbox.
    """

    PENDING, APPROVED, REJECTED = "pending", "approved", "rejected"
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    kind = models.CharField(max_length=30)
    # The record it is about; which table depends on ``kind``.
    target_id = models.BigIntegerField(null=True, blank=True)
    reason = models.TextField()
    payload = models.JSONField(default=dict, blank=True)
    file = models.ForeignKey(TeacherFile, on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    status = models.CharField(max_length=10, default=PENDING)
    decision_note = models.CharField(max_length=300, blank=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["school", "teacher", "kind"])]
        constraints = [
            models.UniqueConstraint(
                fields=["kind", "target_id"],
                condition=Q(status="pending", kind__in=["attendance_correction", "marks_correction"]),
                name="one_open_correction_per_record",
            ),
            models.CheckConstraint(
                condition=Q(status__in=("pending", "approved", "rejected")),
                name="review_request_status_known",
            ),
        ]


class StudentRemark(SchoolOwned):
    student = models.ForeignKey("students.Student", on_delete=models.PROTECT, related_name="+")
    section = models.ForeignKey("academics.Section", on_delete=models.PROTECT, related_name="+")
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
