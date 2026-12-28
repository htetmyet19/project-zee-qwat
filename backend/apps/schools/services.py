from django.db import transaction

from apps.accounts.models import User
from apps.audit.models import AuditAction
from apps.audit.services import diff_fields, record_audit

from .models import School, SchoolSettings
from .selectors import school_settings

EDITABLE_FIELDS = ("name", "name_my", "address_en", "address_my", "phone", "email", "attendance_mode", "school_week")


def update_school_settings(*, school: School, actor: User, ip: str | None, data: dict) -> SchoolSettings:
    """Save the admin's changes to the school's profile and switches, and audit them.

    ``data`` is flat, already validated, and holds any subset of ``EDITABLE_FIELDS``.
    ``name`` is saved on ``School.name``; the rest on the settings row.

    The school row is locked first and the diff is taken under the lock, so two
    first saves run one after the other and make one row. Nothing changed: no row
    is created and no audit entry is written. Returns the current row, saved or default.
    """
    data = {field: data[field] for field in EDITABLE_FIELDS if field in data}
    with transaction.atomic():
        school = School.objects.select_for_update().get(pk=school.pk)
        current = school_settings(school)
        before = {field: school.name if field == "name" else getattr(current, field) for field in data}
        changes = diff_fields(before, data)
        if not changes:
            return current
        row, _ = SchoolSettings.objects.get_or_create(school=school)
        row.school = school  # the locked instance, so the response shows the new name
        for field, (_, value) in changes.items():
            if field != "name":
                setattr(row, field, value)
        if "name" in changes:
            school.name = data["name"]
            school.save(update_fields=["name"])
        row.save()  # even when only the name changed, so updated_at moves
        record_audit(
            school=school,
            actor=actor,
            action=AuditAction.SCHOOL_SETTINGS_UPDATED,
            target=row,
            changes=changes,
            ip=ip,
        )
    return row
