"""The school office's answer to a teacher's request.

No URL reaches this. Admin's review screen will call it when it is built; until
then only tests and the demo seed do.
"""

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Role
from apps.accounts.services import update_school_user
from apps.attendance.services import apply_correction as correct_attendance
from apps.audit.services import record_audit
from apps.examinations.services import apply_correction as correct_marks

from .errors import ApiError
from .models import ReviewRequest

# What an approval changes. The other kinds only record the answer.
ON_APPROVE = {"attendance_correction": correct_attendance, "marks_correction": correct_marks}


@transaction.atomic
def decide(*, admin, request_id, approve, note="", ip=None):
    """Approve or refuse one waiting request of the admin's own school."""
    if admin.role != Role.SCHOOL_ADMIN:
        raise ApiError("not_allowed", 403)
    row = ReviewRequest.objects.select_for_update().filter(pk=request_id, school=admin.school).first()
    if row is None:
        raise ApiError("not_found", 404)
    if row.status != ReviewRequest.PENDING:
        raise ApiError("already_decided", 409)
    if approve and row.kind == "contact_correction":
        update_school_user(actor=admin, user=row.teacher, changes={"phone": row.payload["phone"]}, ip=ip)
    elif approve and row.kind in ON_APPROVE:
        ON_APPROVE[row.kind](row)
    row.status = ReviewRequest.APPROVED if approve else ReviewRequest.REJECTED
    row.decision_note, row.decided_by, row.decided_at = note, admin, timezone.now()
    row.save()
    record_audit(
        school=row.school,
        actor=admin,
        action=f"teacher_request.{row.status}",
        target=row,
        changes={"status": [ReviewRequest.PENDING, row.status]},
        ip=ip,
    )
    return row
