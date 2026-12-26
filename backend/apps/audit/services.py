from django.db.models import Model

from .models import AuditLog

SENSITIVE_FIELDS = {"password", "last_login"}


def record_audit(
    *,
    school,
    actor,
    action: str,
    target: Model,
    changes: dict | None = None,
    ip: str | None = None,
) -> AuditLog:
    safe_changes = {k: v for k, v in (changes or {}).items() if k not in SENSITIVE_FIELDS}
    return AuditLog.objects.create(
        school=school,
        actor=actor,
        action=action,
        target_type=target._meta.model_name,
        target_id=str(target.pk),
        changes=safe_changes,
        ip_address=ip,
    )


def diff_fields(before: dict, after: dict) -> dict[str, list]:
    keys = before.keys() | after.keys()
    return {
        key: [before.get(key), after.get(key)]
        for key in sorted(keys)
        if before.get(key) != after.get(key)
    }
