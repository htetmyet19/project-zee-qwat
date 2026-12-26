"""Minimal academic records that Finance reads. The Admin module owns and extends them."""
from django.db import models

from apps.common.models import Named


class AcademicYear(Named):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    start = models.DateField()
    end = models.DateField()


class Branch(Named):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="branches")


class Grade(Named):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    order = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["order"]
