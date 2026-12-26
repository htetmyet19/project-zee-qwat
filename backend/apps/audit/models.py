from django.conf import settings
from django.db import models

from apps.common.models import Permanent


class AuditLog(Permanent):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT, related_name="+", null=True)
    at = models.DateTimeField(auto_now_add=True)
    action = models.CharField(max_length=30)
    object_type = models.CharField(max_length=40)
    object_id = models.PositiveBigIntegerField()
    label = models.CharField(max_length=200)
    detail = models.JSONField(default=dict)

    class Meta:
        ordering = ["-id"]
        indexes = [models.Index(fields=["school", "-id"])]

    def save(self, *args, **kwargs):
        if self.pk:
            raise RuntimeError("Audit entries cannot be changed.")
        super().save(*args, **kwargs)


def audit(user, action, obj, **detail):
    AuditLog.objects.create(
        school=obj.school,
        user=user,
        action=action,
        object_type=obj._meta.model_name,
        object_id=obj.pk,
        label=str(obj)[:200],
        detail={k: str(v) for k, v in detail.items() if v not in (None, "")},
    )
