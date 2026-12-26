"""Finance entries in the shared audit log."""
from apps.audit.services import record_audit

PREFIX = "finance."


def audit(user, action, target, *, label=None, school=None, **changes):
    record_audit(
        school=school or target.school, actor=user, action=PREFIX + action, target=target,
        changes={"label": str(label or target)[:200], **{k: str(v) for k, v in changes.items() if v not in (None, "")}},
    )
