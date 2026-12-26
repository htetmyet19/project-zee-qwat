"""Admin's side of the inbox. NOT reachable from any URL.

Until the Admin portal exists, only tests and `manage.py dev_admin` call this.
Each Faculty app registers what an approval changes in its own tables.
"""

from django.db import transaction
from django.utils import timezone

from apps.audit.services import record_audit
from apps.integration.errors import ApiError

from .directory import notify
from .models import ReviewRequest

ON_APPROVE = {}

LINKS = {
    "contact_correction": "/faculty/profile",
    "allocation_change": "/faculty/classes",
    "schedule_change": "/faculty/timetable",
    "attendance_correction": "/faculty/attendance",
    "marks_correction": "/faculty/marks",
    "exam_issue": "/faculty/exams",
    "student_referral": "/faculty/progress",
    "leave": "/faculty/leave",
    "safeguarding": "/faculty/messages",
}


def on_approve(kind):
    def register(function):
        ON_APPROVE[kind] = function
        return function

    return register


@transaction.atomic
def decide(request_id, approve, note="", admin=None):
    row = (
        ReviewRequest.objects.select_for_update()
        .select_related("staff__school")
        .filter(pk=request_id)
        .first()
    )
    if row is None:
        raise ApiError("not_found", 404)
    if row.status != ReviewRequest.PENDING:
        raise ApiError("already_decided", 409)
    if approve and row.kind in ON_APPROVE:
        ON_APPROVE[row.kind](row)
    row.status = ReviewRequest.APPROVED if approve else ReviewRequest.REJECTED
    row.decision_note, row.decided_at = note, timezone.now()
    row.save()
    notify(row.staff, f"request_{row.status}", LINKS.get(row.kind, ""), kind=row.kind)
    record_audit(school=row.school, actor=admin, action=f"request.{row.status}", target=row)
    return row


@on_approve("contact_correction")
def _update_contact(row):
    user = row.staff.user
    if "phone" in row.payload:
        user.phone = row.payload["phone"]
        user.save(update_fields=["phone"])
    if "address" in row.payload:
        row.staff.address = row.payload["address"]
        row.staff.save(update_fields=["address"])
