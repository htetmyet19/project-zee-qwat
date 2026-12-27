"""Finance entries in the shared audit log."""
from apps.audit.services import record_audit

PREFIX = "finance."


def _pair(value):
    """The shared log stores [before, after]. A (before, after) tuple is a change; any other value is new."""
    before, after = value if isinstance(value, tuple) else (None, value)
    return [None if before is None else str(before), str(after)]


def audit(user, action, target, *, label=None, school=None, **changes):
    record_audit(
        school=school or target.school, actor=user, action=PREFIX + action, target=target,
        changes={"label": _pair(str(label or target)[:200]), **{k: _pair(v) for k, v in changes.items() if v not in (None, "")}},
    )
