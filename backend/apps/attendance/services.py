from django.db import IntegrityError, transaction

from apps.integration.decisions import on_approve
from apps.integration.directory import allocations, audit, lessons, roster
from apps.integration.errors import ApiError
from apps.integration.forms import parse_uuid
from apps.integration.models import ClassSection, ReviewRequest, TimetableSlot

from .models import AttendanceEntry, AttendanceRegister


def takes_by_period(teacher):
    return teacher.policy.attendance_mode == "period"


def check_date(teacher, date):
    if date > teacher.today:
        raise ApiError("attendance_future_date")
    if teacher.term is None or not teacher.term.starts_on <= date <= teacher.term.ends_on:
        raise ApiError("attendance_outside_term")


def sessions(teacher, date):
    """Every register this teacher may take on a date: [(class, slot or None, lesson or None)]."""
    mine = [lesson for lesson in lessons(teacher, date, date) if lesson.mine]
    if takes_by_period(teacher):
        return [(lesson.slot.class_section, lesson.slot, lesson) for lesson in mine]
    # Whole-day registers: any assigned class that has school that day.
    meets = set(
        TimetableSlot.objects.filter(school=teacher.school, weekday=date.weekday()).values_list(
            "class_section_id", flat=True
        )
    )
    found = {}
    for lesson in mine:
        found.setdefault(lesson.slot.class_section_id, (lesson.slot.class_section, None, lesson))
    for allocation in allocations(teacher):
        section = allocation.class_section
        if section.pk in meets:
            found.setdefault(section.pk, (section, None, None))
    return sorted(found.values(), key=lambda item: (item[0].grade, item[0].section))


def require_session(teacher, class_id, date, slot_id):
    """Check membership, term, class, date and period together, on every read and write."""
    check_date(teacher, date)
    by_period = takes_by_period(teacher)
    known = allocations(teacher).filter(class_section_id=class_id).exists()
    for section, slot, lesson in sessions(teacher, date):
        if section.pk == class_id:
            if not by_period or slot.pk == slot_id:
                return section, slot, lesson
            known = True
    if not known:
        raise ApiError("class_not_assigned", 404)
    if by_period and slot_id is None:
        raise ApiError("validation_failed", fields={"slot_id": "required"})
    raise ApiError("no_class_that_day")


def find_register(section, date, slot):
    return AttendanceRegister.objects.filter(class_section=section, date=date, slot=slot).first()


def _read_entries(raw, allowed_ids):
    """Reject unknown students, duplicates and unknown statuses before anything is written."""
    if not isinstance(raw, list) or len(raw) > 500:
        raise ApiError("invalid_request")
    entries = {}
    for item in raw:
        student_id = parse_uuid(item.get("student_id")) if isinstance(item, dict) else None
        if student_id is None or student_id in entries or student_id not in allowed_ids:
            raise ApiError("roster_mismatch")
        if item.get("status") not in AttendanceEntry.STATUSES:
            raise ApiError("attendance_incomplete", fields={str(student_id): "required"})
        entries[student_id] = item["status"]
    return entries


@transaction.atomic
def submit(teacher, class_id, date, slot_id, raw_entries):
    section, slot, _ = require_session(teacher, class_id, date, slot_id)
    if find_register(section, date, slot):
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
                school=teacher.school, class_section=section, date=date, slot=slot, submitted_by=teacher.staff
            )
    except IntegrityError as error:  # two clicks, or two teachers, at the same moment
        raise ApiError("register_exists", 409) from error
    AttendanceEntry.objects.bulk_create(
        AttendanceEntry(school=teacher.school, register=register, student_id=pk, status=status)
        for pk, status in entries.items()
    )
    audit(teacher, "attendance.submitted", register)
    return register


@transaction.atomic
def request_correction(teacher, register_id, reason, raw_changes):
    register = (
        AttendanceRegister.objects.select_for_update().filter(pk=register_id, school=teacher.school).first()
    )
    if register is None:
        raise ApiError("not_found", 404)
    require_session(teacher, register.class_section_id, register.date, register.slot_id)
    current = dict(register.entries.values_list("student_id", "status"))
    changes = [
        {"student_id": str(pk), "from": current[pk], "to": status}
        for pk, status in _read_entries(raw_changes, current.keys()).items()
        if status != current[pk]
    ]
    if not changes:
        raise ApiError("no_changes")
    if ReviewRequest.objects.filter(
        kind="attendance_correction", target_id=register.pk, status="pending"
    ).exists():
        raise ApiError("correction_pending", 409)
    row = ReviewRequest.objects.create(
        school=teacher.school,
        staff=teacher.staff,
        kind="attendance_correction",
        target_id=register.pk,
        reason=reason,
        payload={"changes": changes},
    )
    audit(teacher, "attendance.correction_requested", register)
    return row


@on_approve("attendance_correction")
def apply_correction(row):
    """Runs only when Admin approves. The original values stay in the request's payload."""
    for change in row.payload["changes"]:
        updated = AttendanceEntry.objects.filter(
            register_id=row.target_id,
            school=row.school,
            student_id=change["student_id"],
            status=change["from"],
        ).update(status=change["to"])
        if updated != 1:
            raise ApiError("record_changed", 409)


def totals(entries):
    counts = dict.fromkeys(AttendanceEntry.STATUSES, 0)
    for status in entries:
        counts[status] += 1
    return counts


def class_summary(section: ClassSection):
    by_student = {}
    for student_id, status in AttendanceEntry.objects.filter(register__class_section=section).values_list(
        "student_id", "status"
    ):
        by_student.setdefault(student_id, []).append(status)
    return {student_id: totals(statuses) for student_id, statuses in by_student.items()}
