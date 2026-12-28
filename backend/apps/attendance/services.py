"""Attendance is taken once a day per class, by any teacher of that class."""

from collections import Counter

from django.db import IntegrityError, transaction

from apps.teacher_portal.directory import audit, my_sections, require_class, roster, term_on
from apps.teacher_portal.errors import ApiError
from apps.teacher_portal.forms import parse_id
from apps.teacher_portal.models import ReviewRequest

from .models import AttendanceEntry, AttendanceRegister


def check_date(teacher, date):
    if date > teacher.today:
        raise ApiError("attendance_future_date")
    if term_on(teacher, date) is None:
        raise ApiError("attendance_outside_term")


def sessions(teacher, date):
    """[(class, submitted?)] for a date. The teacher's own class comes first; none outside a term."""
    if term_on(teacher, date) is None:
        return []
    sections = list(my_sections(teacher))
    submitted = set(
        AttendanceRegister.objects.filter(section__in=sections, date=date).values_list("section_id", flat=True)
    )
    sections.sort(key=lambda section: section.class_teacher_id != teacher.user.pk)  # keeps the class order
    return [(section, section.pk in submitted) for section in sections]


def find_register(section, date):
    return AttendanceRegister.objects.select_related("submitted_by").filter(section=section, date=date).first()


def _read_entries(raw, allowed_ids):
    """Reject unknown students, duplicates and unknown statuses before anything is written."""
    if not isinstance(raw, list) or len(raw) > 500:
        raise ApiError("invalid_request")
    entries = {}
    for item in raw:
        student_id = parse_id(item.get("student_id")) if isinstance(item, dict) else None
        if student_id is None or student_id in entries or student_id not in allowed_ids:
            raise ApiError("roster_mismatch")
        if item.get("status") not in AttendanceEntry.STATUSES:
            raise ApiError("attendance_incomplete", fields={str(student_id): "required"})
        entries[student_id] = item["status"]
    return entries


@transaction.atomic
def submit(teacher, section_id, date, raw_entries):
    """Save the whole class at once, or nothing."""
    section = require_class(teacher, section_id)
    check_date(teacher, date)
    if find_register(section, date):
        raise ApiError("register_exists", 409)
    student_ids = {student.pk for student in roster(section, date)}
    if not student_ids:
        raise ApiError("roster_empty")
    entries = _read_entries(raw_entries, student_ids)
    missing = student_ids - entries.keys()
    if missing:
        raise ApiError("attendance_incomplete", fields={str(pk): "required" for pk in missing})
    try:
        with transaction.atomic():
            register = AttendanceRegister.objects.create(
                school=teacher.school, section=section, date=date, submitted_by=teacher.user
            )
    except IntegrityError as error:  # two clicks, or two teachers, at the same moment
        raise ApiError("register_exists", 409) from error
    AttendanceEntry.objects.bulk_create(
        AttendanceEntry(school=teacher.school, register=register, student_id=pk, status=status)
        for pk, status in entries.items()
    )
    audit(teacher, "attendance.submitted", register, section, date=[None, date])
    return section


@transaction.atomic
def request_correction(teacher, register_id, reason, raw_changes):
    """The register stays as it is until the school office approves."""
    register = AttendanceRegister.objects.select_for_update().get(pk=register_id, school=teacher.school)
    section = require_class(teacher, register.section_id)
    current = dict(register.entries.values_list("student_id", "status"))
    changes = [
        {"student_id": str(pk), "from": current[pk], "to": status}
        for pk, status in _read_entries(raw_changes, current.keys()).items()
        if status != current[pk]
    ]
    if not changes:
        raise ApiError("no_changes")
    about = {"kind": "attendance_correction", "target_id": register.pk}
    if ReviewRequest.objects.filter(**about, status=ReviewRequest.PENDING).exists():
        raise ApiError("correction_pending", 409)
    row = ReviewRequest.objects.create(
        school=teacher.school, teacher=teacher.user, reason=reason, payload={"changes": changes}, **about
    )
    audit(teacher, "teacher_request.created", row, section)
    return row


def apply_correction(row):
    """Runs only when the school office approves. The request's payload keeps the original values."""
    for change in row.payload["changes"]:
        updated = AttendanceEntry.objects.filter(
            register_id=row.target_id,
            school=row.school,
            student_id=change["student_id"],
            status=change["from"],
        ).update(status=change["to"])
        if updated != 1:
            raise ApiError("record_changed", 409)


def totals(statuses):
    counts = Counter(statuses)
    return {status: counts[status] for status in AttendanceEntry.STATUSES}


def class_summary(section):
    """{student ID: totals} for every day this class was marked."""
    by_student = {}
    for student_id, status in AttendanceEntry.objects.filter(register__section=section).values_list(
        "student_id", "status"
    ):
        by_student.setdefault(student_id, []).append(status)
    return {student_id: totals(statuses) for student_id, statuses in by_student.items()}
