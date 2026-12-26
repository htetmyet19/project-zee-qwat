"""Every change to a StudentRequest goes through here, so each one is audited."""

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Role
from apps.audit.services import record_audit

from .models import RequestStatus, StudentRequest

REVIEW_DECISIONS = (RequestStatus.APPROVED, RequestStatus.REJECTED)


class RequestError(Exception):
    """A business rule was broken; the message is safe to show to the user."""


@transaction.atomic
def submit_request(*, student, ip=None, **fields) -> StudentRequest:
    request = StudentRequest.objects.create(school=student.school, student=student, **fields)
    # The reason can hold health or family details, so it stays out of the audit log.
    record_audit(
        school=student.school,
        actor=student,
        action="student_request.submitted",
        target=request,
        changes={"type": [None, request.type], "status": [None, request.status]},
        ip=ip,
    )
    return request


def cancel_request(*, student, request_id, ip=None) -> StudentRequest:
    return _close(
        queryset=StudentRequest.objects.filter(student=student, school=student.school),
        request_id=request_id,
        actor=student,
        status=RequestStatus.CANCELLED,
        action="student_request.cancelled",
        ip=ip,
    )


def review_request(*, reviewer, request_id, decision, note="", ip=None) -> StudentRequest:
    """For the staff review screen, which is not built yet.

    Only school admins may review until the team agrees who handles each type.
    """
    if reviewer.role != Role.SCHOOL_ADMIN:
        raise RequestError("You are not allowed to review requests.")
    if decision not in REVIEW_DECISIONS:
        raise RequestError("Choose approve or reject.")
    return _close(
        queryset=StudentRequest.objects.filter(school=reviewer.school),
        request_id=request_id,
        actor=reviewer,
        status=decision,
        action=f"student_request.{RequestStatus(decision).value}",
        ip=ip,
        reviewed_by=reviewer,
        review_note=note,
    )


@transaction.atomic
def _close(*, queryset, request_id, actor, status, action, ip, **fields) -> StudentRequest:
    # The row lock stops a cancel and an approval from both succeeding.
    request = queryset.select_for_update().get(pk=request_id)
    if request.status != RequestStatus.PENDING:
        raise RequestError("This request has already been closed.")
    request.status = status
    request.closed_at = timezone.now()
    for name, value in fields.items():
        setattr(request, name, value)
    request.save(update_fields=["status", "closed_at", *fields])
    record_audit(
        school=request.school,
        actor=actor,
        action=action,
        target=request,
        changes={"status": [RequestStatus.PENDING.value, RequestStatus(status).value]},
        ip=ip,
    )
    return request
