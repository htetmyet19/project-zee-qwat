from django.db import models

from apps.integration.models import ClassSection, SchoolOwned, StaffMember, StoredFile, Student, Subject


class Assignment(SchoolOwned):
    DRAFT, PUBLISHED = "draft", "published"
    class_section = models.ForeignKey(ClassSection, models.PROTECT, related_name="+")
    subject = models.ForeignKey(Subject, models.PROTECT, related_name="+")
    created_by = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    title = models.CharField(max_length=160)
    instructions = models.TextField()
    due_at = models.DateTimeField()
    max_points = models.DecimalField(max_digits=6, decimal_places=2)
    attachment = models.ForeignKey(StoredFile, models.PROTECT, null=True, blank=True, related_name="+")
    status = models.CharField(max_length=10, default=DRAFT)
    created_at = models.DateTimeField(auto_now_add=True)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(max_points__gt=0), name="assignment_points_positive"),
            models.CheckConstraint(
                condition=models.Q(status="draft", published_at__isnull=True)
                | models.Q(status="published", published_at__isnull=False),
                name="assignment_status_matches_date",
            ),
        ]


class Submission(SchoolOwned):
    """Written by the Students portal; graded here."""

    SUBMITTED, RETURNED = "submitted", "returned"
    assignment = models.ForeignKey(Assignment, models.PROTECT, related_name="submissions")
    student = models.ForeignKey(Student, models.PROTECT, related_name="+")
    text = models.TextField(blank=True)
    file = models.ForeignKey(StoredFile, models.PROTECT, null=True, blank=True, related_name="+")
    submitted_at = models.DateTimeField()
    status = models.CharField(max_length=10, default=SUBMITTED)
    points = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    feedback = models.TextField(blank=True)
    returned_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["assignment", "student"], name="one_submission_per_student"),
            models.CheckConstraint(
                condition=models.Q(points__isnull=True) | models.Q(points__gte=0),
                name="submission_points_not_negative",
            ),
            models.CheckConstraint(
                condition=~models.Q(status="returned") | models.Q(points__isnull=False),
                name="returned_work_has_points",
            ),
        ]


class LearningResource(SchoolOwned):
    DRAFT, PUBLISHED, ARCHIVED = "draft", "published", "archived"
    class_section = models.ForeignKey(ClassSection, models.PROTECT, related_name="+")
    subject = models.ForeignKey(Subject, models.PROTECT, related_name="+")
    created_by = models.ForeignKey(StaffMember, models.PROTECT, related_name="+")
    kind = models.CharField(max_length=10)  # note | worksheet | link
    title = models.CharField(max_length=160)
    body = models.TextField(blank=True)
    url = models.URLField(max_length=500, blank=True)
    file = models.ForeignKey(StoredFile, models.PROTECT, null=True, blank=True, related_name="+")
    status = models.CharField(max_length=10, default=DRAFT)
    updated_at = models.DateTimeField(auto_now=True)
