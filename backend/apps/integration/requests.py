"""What a teacher may ask Admin for. Each kind validates its own payload."""

from django.db import transaction

from apps.integration.errors import ApiError

from .directory import allocations, audit, lessons, require_class, require_student
from .files import file_json, own_file
from .forms import Form
from .models import ReviewRequest, StaffMember

LEAVE_TYPES = ("casual", "medical", "earned", "other")
REFERRAL_TYPES = ("academic", "attendance", "wellbeing")


def contact_correction(teacher, form):
    # The e-mail address is the sign-in name, so changing it stays with Admin's user management.
    current = {"phone": teacher.staff.user.phone, "address": teacher.staff.address}
    payload = {}
    for name, limit in (("phone", 30), ("address", 200)):
        value = form.text(name, limit, required=False)
        if value and value != current[name]:
            payload[name] = value
    form.check()
    if not payload:
        raise ApiError("no_changes")
    return payload, None


def allocation_change(teacher, form):
    class_id = form.id("class_id", required=False)
    form.check()
    if class_id:
        section = require_class(teacher, class_id)
        return {"grade": section.grade, "section": section.section}, class_id
    return {}, None


def schedule_change(teacher, form):
    slot_id, date = form.id("slot_id"), form.date("date")
    form.check()
    if date < teacher.today:
        raise ApiError("validation_failed", fields={"date": "date_in_past"})
    lesson = next(
        (item for item in lessons(teacher, date, date) if item.slot.pk == slot_id and item.mine), None
    )
    if lesson is None:
        raise ApiError("lesson_not_assigned", 404)
    section = lesson.slot.class_section
    return {
        "date": str(date),
        "period": lesson.slot.period_no,
        "starts": lesson.slot.starts.strftime("%H:%M"),
        "grade": section.grade,
        "section": section.section,
    }, slot_id


def exam_issue(teacher, form):
    from apps.examinations.models import ExamPaper  # Faculty app; imported late to avoid a cycle
    from apps.examinations.services import papers

    paper_id = form.id("paper_id")
    form.check()
    on_duty = ExamPaper.objects.filter(
        pk=paper_id, school=teacher.school, exam__is_published=True, duties__staff=teacher.staff
    ).exists()
    if not on_duty and not papers(teacher).filter(pk=paper_id).exists():
        raise ApiError("paper_not_assigned", 404)
    return {}, paper_id


def student_referral(teacher, form):
    student_id = form.id("student_id")
    category = form.choice("category", REFERRAL_TYPES)
    form.check()
    require_student(teacher, student_id)
    return {"category": category}, student_id


def safeguarding(teacher, form):
    student_id = form.id("student_id", required=False)
    form.check()
    if student_id:
        require_student(teacher, student_id)
    return {}, student_id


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
        staff=teacher.staff,
        kind="leave",
        status__in=("pending", "approved"),
        payload__starts_on__lte=str(end),
        payload__ends_on__gte=str(start),
    )
    if overlapping.exists():
        raise ApiError("leave_overlaps", 409)
    return {"leave_type": leave_type, "starts_on": str(start), "ends_on": str(end)}, None


KINDS = {
    "contact_correction": contact_correction,
    "allocation_change": allocation_change,
    "schedule_change": schedule_change,
    "exam_issue": exam_issue,
    "student_referral": student_referral,
    "safeguarding": safeguarding,
    "leave": leave,
}


@transaction.atomic
def create(teacher, data):
    form = Form(data)
    kind = form.choice("kind", KINDS)
    form.check()
    # Serialise this teacher's requests, so a double click cannot create two.
    StaffMember.objects.select_for_update().get(pk=teacher.staff.pk)
    reason = form.text("reason", 2000)
    file_id = form.id("file_id", required=False) if kind == "leave" else None
    payload, target_id = KINDS[kind](teacher, form)
    same = {
        "staff": teacher.staff,
        "kind": kind,
        "target_id": target_id,
        "payload": payload,
        "reason": reason,
    }
    if ReviewRequest.objects.filter(**same, status="pending").exists():
        raise ApiError("request_already_sent", 409)
    row = ReviewRequest.objects.create(school=teacher.school, file=own_file(teacher, file_id), **same)
    audit(teacher, f"{kind}.requested", row)
    return row


def request_json(teacher, row):
    return {
        "id": row.pk,
        "kind": row.kind,
        "status": row.status,
        "reason": row.reason,
        "payload": row.payload,
        "target_id": row.target_id,
        "file": file_json(row.file),
        "decision_note": row.decision_note,
        "created_at": teacher.stamp(row.created_at),
        "decided_at": teacher.stamp(row.decided_at),
    }


def visible_requests(teacher, kind):
    rows = ReviewRequest.objects.filter(staff=teacher.staff, school=teacher.school, kind=kind).select_related(
        "file"
    )
    if kind in ("student_referral", "safeguarding"):  # hide records about students no longer taught
        from .models import Enrollment

        taught = Enrollment.objects.filter(class_section__in=allocations(teacher).values("class_section"))
        rows = rows.filter(target_id__in=taught.values("student_id")) | rows.filter(target_id__isnull=True)
    return rows.order_by("-created_at")
