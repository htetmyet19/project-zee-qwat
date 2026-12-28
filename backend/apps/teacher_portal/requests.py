"""What a teacher may ask the school office for. Each kind checks its own details."""

from django.db import transaction
from django.db.models import Q

from apps.accounts.models import User
from apps.examinations.services import relevant_papers

from .directory import audit, class_json, my_students, require_class, require_student, stamp
from .errors import ApiError
from .files import file_json, own_file
from .forms import Form
from .models import ReviewRequest

LEAVE_TYPES = ("casual", "medical", "earned", "other")
SUPPORT_TYPES = ("academic", "attendance", "wellbeing")


# Each returns (payload, ID of the record it is about, or None).


def contact_correction(teacher, form):
    # The e-mail address is the sign-in name, so changing it stays with Admin's user management.
    phone = form.text("phone", 30)
    form.check()
    if phone == teacher.user.phone:
        raise ApiError("no_changes")
    return {"phone": phone}, None


def allocation_change(teacher, form):
    section_id = form.id("class_id", required=False)
    form.check()
    if section_id is None:
        return {}, None
    return {"class": class_json(require_class(teacher, section_id))["name"]}, section_id


def exam_issue(teacher, form):
    paper_id = form.id("paper_id")
    form.check()
    if not relevant_papers(teacher).filter(pk=paper_id).exists():
        raise ApiError("paper_not_assigned", 404)
    return {}, paper_id


def student_referral(teacher, form):
    student_id = form.id("student_id")
    category = form.choice("category", SUPPORT_TYPES)
    form.check()
    require_student(teacher, student_id)
    return {"category": category}, student_id


def leave(teacher, form):
    leave_type = form.choice("leave_type", LEAVE_TYPES)
    start, end = form.date("starts_on"), form.date("ends_on")
    if start and end:
        if end < start:
            form.errors["ends_on"] = "end_before_start"
        elif (end - start).days > 180:
            form.errors["ends_on"] = "range_too_long"
    form.check()
    overlapping = ReviewRequest.objects.filter(
        teacher=teacher.user,
        kind="leave",
        status__in=(ReviewRequest.PENDING, ReviewRequest.APPROVED),
        payload__starts_on__lte=str(end),
        payload__ends_on__gte=str(start),
    )
    if overlapping.exists():
        raise ApiError("leave_overlaps", 409)
    return {"leave_type": leave_type, "starts_on": str(start), "ends_on": str(end)}, None


KINDS = {
    "contact_correction": contact_correction,
    "allocation_change": allocation_change,
    "exam_issue": exam_issue,
    "student_referral": student_referral,
    "leave": leave,
}


@transaction.atomic
def create(teacher, data):
    form = Form(data)
    kind = form.choice("kind", KINDS)
    form.check()
    # One at a time per teacher, so a double click cannot create two.
    User.objects.select_for_update().get(pk=teacher.user.pk)
    reason = form.text("reason", 2000)
    file_id = form.id("file_id", required=False) if kind == "leave" else None
    payload, target_id = KINDS[kind](teacher, form)
    same = {
        "teacher": teacher.user,
        "kind": kind,
        "target_id": target_id,
        "payload": payload,
        "reason": reason,
    }
    if ReviewRequest.objects.filter(**same, status=ReviewRequest.PENDING).exists():
        raise ApiError("request_already_sent", 409)
    row = ReviewRequest.objects.create(school=teacher.school, file=own_file(teacher, file_id), **same)
    audit(teacher, "teacher_request.created", row)
    return row


def visible_requests(teacher, kind):
    """The teacher's own requests, without those about students they no longer teach."""
    return (
        ReviewRequest.objects.filter(teacher=teacher.user, school=teacher.school, kind=kind)
        .filter(~Q(kind="student_referral") | Q(target_id__in=my_students(teacher).values("pk")))
        .select_related("file")
        .order_by("-created_at")
    )


def request_json(row):
    return {
        "id": str(row.pk),
        "kind": row.kind,
        "status": row.status,
        "reason": row.reason,
        "payload": row.payload,
        "target_id": str(row.target_id) if row.target_id else None,
        "file": file_json(row.file),
        "decision_note": row.decision_note,
        "created_at": stamp(row.created_at),
    }


def correction_json(row):
    """A request to correct attendance or marks, as its own page shows it."""
    return {
        "id": str(row.pk),
        "status": row.status,
        "reason": row.reason,
        "changes": row.payload["changes"],
        "decision_note": row.decision_note,
        "created_at": stamp(row.created_at),
    }
