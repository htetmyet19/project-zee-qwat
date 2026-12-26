"""Minimal student records that Finance reads. The Students module owns and extends them."""
from django.conf import settings
from django.db import models

from apps.common.models import Named


class Guardian(Named):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    user = models.OneToOneField(settings.AUTH_USER_MODEL, models.PROTECT, null=True, blank=True, related_name="guardian")
    phone = models.CharField(max_length=40, blank=True)


class Student(Named):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    branch = models.ForeignKey("academics.Branch", models.PROTECT, related_name="+")
    grade = models.ForeignKey("academics.Grade", models.PROTECT, related_name="students")
    guardian = models.ForeignKey(Guardian, models.PROTECT, related_name="students")
    # Admission fees are only charged in the year the student joined.
    admission_year = models.ForeignKey("academics.AcademicYear", models.PROTECT, related_name="+")
    code = models.CharField(max_length=20)
    section = models.CharField(max_length=10, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]
        constraints = [models.UniqueConstraint(fields=["school", "code"], name="student_code_per_school")]
