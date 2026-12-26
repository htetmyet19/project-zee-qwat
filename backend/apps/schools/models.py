from django.db import models

from apps.common.models import Named


class School(Named):
    address_en = models.CharField(max_length=250, blank=True)
    address_my = models.CharField(max_length=250, blank=True)
    phone = models.CharField(max_length=60, blank=True)


class Branch(Named):
    school = models.ForeignKey(School, models.PROTECT, related_name="branches")
