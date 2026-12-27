"""Exams, their papers and duties, and the marks.

The school office sets up and publishes exams; teachers read them and enter
marks. The tables live here until the team decides who owns them (issue #8).
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.teacher_portal.models import SchoolOwned, TeacherFile


class Exam(SchoolOwned):
    term = models.ForeignKey("academics.Term", on_delete=models.PROTECT, related_name="+")
    name = models.CharField(max_length=120)
    name_my = models.CharField(max_length=120, blank=True, default="")
    instructions = models.TextField(blank=True)
    instructions_my = models.TextField(blank=True)
    is_published = models.BooleanField(default=False)


class ExamPaper(SchoolOwned):
    """One subject for one class, with its own marking rules."""

    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="papers")
    section = models.ForeignKey("academics.Section", on_delete=models.PROTECT, related_name="+")
    subject = models.ForeignKey("academics.Subject", on_delete=models.PROTECT, related_name="+")
    date = models.DateField()
    starts = models.TimeField()
    ends = models.TimeField()
    room = models.CharField(max_length=30, blank=True)
    max_mark = models.DecimalField(max_digits=6, decimal_places=2)
    pass_mark = models.DecimalField(max_digits=6, decimal_places=2)
    decimal_places = models.PositiveSmallIntegerField(default=0)
    # [{"label": "A", "min_percent": 80}, ...] highest first
    grade_bands = models.JSONField(default=list, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["exam", "section", "subject"], name="one_paper_per_subject"),
            models.CheckConstraint(
                condition=Q(
                    max_mark__gt=0,
                    pass_mark__gte=0,
                    pass_mark__lte=models.F("max_mark"),
                    decimal_places__lte=2,
                ),
                name="paper_marking_rules_valid",
            ),
        ]


class ExamDuty(SchoolOwned):
    paper = models.ForeignKey(ExamPaper, on_delete=models.CASCADE, related_name="duties")
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    role = models.CharField(max_length=20)  # invigilator | chief_invigilator


class QuestionPaper(SchoolOwned):
    paper = models.ForeignKey(ExamPaper, on_delete=models.PROTECT, related_name="question_papers")
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    file = models.ForeignKey(TeacherFile, on_delete=models.PROTECT, related_name="+")
    submitted_at = models.DateTimeField(auto_now_add=True)


class MarkSheet(SchoolOwned):
    """draft -> submitted -> approved -> published, or submitted -> returned -> submitted.

    A teacher may only move a sheet to `submitted`. The school office does the rest.
    """

    DRAFT, SUBMITTED, RETURNED, APPROVED, PUBLISHED = (
        "draft",
        "submitted",
        "returned",
        "approved",
        "published",
    )
    paper = models.OneToOneField(ExamPaper, on_delete=models.PROTECT, related_name="sheet")
    status = models.CharField(max_length=10, default=DRAFT)
    version = models.PositiveIntegerField(default=1)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    submitted_at = models.DateTimeField(null=True, blank=True)
    review_note = models.CharField(max_length=300, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=("draft", "submitted", "returned", "approved", "published")),
                name="mark_sheet_status_known",
            )
        ]


class MarkEntry(SchoolOwned):
    """No row = blank. absent=True = explicitly absent. mark=0 = a real zero."""

    sheet = models.ForeignKey(MarkSheet, on_delete=models.CASCADE, related_name="entries")
    student = models.ForeignKey("students.Student", on_delete=models.PROTECT, related_name="+")
    mark = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    absent = models.BooleanField(default=False)

    class Meta:
        verbose_name_plural = "mark entries"
        constraints = [
            models.UniqueConstraint(fields=["sheet", "student"], name="one_mark_per_student"),
            models.CheckConstraint(
                condition=Q(absent=True, mark__isnull=True)
                | Q(absent=False, mark__isnull=False, mark__gte=0),
                name="mark_or_absent",
            ),
        ]
