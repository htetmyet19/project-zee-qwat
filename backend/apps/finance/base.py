from django.conf import settings
from django.db import models


def names(item):
    """The English and Burmese name of any record. A record of another module may have no Burmese name yet."""
    en = getattr(item, "name_en", None) or getattr(item, "full_name", None) or str(item)
    # A class is known by its grade and its letter together ("Grade 5 A").
    return {"en": en, "my": getattr(item, "display_name_my", None) or getattr(item, "name_my", None) or en}


def code_of(item):
    return getattr(item, "code", None) or getattr(item, "admission_no", None)


class Named(models.Model):
    name_en = models.CharField(max_length=120)
    name_my = models.CharField(max_length=120)

    class Meta:
        abstract = True

    def __str__(self):
        return self.name_en


class SchoolOwned(models.Model):
    """Every tenant record carries its school. API views filter on it (see apps.finance.api_base)."""

    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+", editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, models.PROTECT, related_name="+", null=True, blank=True, editable=False
    )

    class Meta:
        abstract = True


class PermanentQuerySet(models.QuerySet):
    def delete(self):
        raise RuntimeError("Posted records are permanent. Use a reversal or a credit note.")


class Permanent(models.Model):
    """Posted financial records and audit entries can never be deleted."""

    objects = PermanentQuerySet.as_manager()

    class Meta:
        abstract = True

    def delete(self, *args, **kwargs):
        raise RuntimeError("Posted records are permanent. Use a reversal or a credit note.")
