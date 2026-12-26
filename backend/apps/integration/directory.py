"""The one door between Faculty code and data that Admin owns.

Every function starts from the signed-in teacher, so a school or teacher ID
sent by the browser is never used as proof of access. When Admin's real
modules land, re-implement these functions and keep their signatures.
"""

import datetime as dt
from dataclasses import dataclass, field
from functools import cached_property
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone

from apps.audit.request import get_client_ip
from apps.audit.services import record_audit
from apps.integration.errors import ApiError

from .models import (
    Allocation,
    ClassSection,
    Enrollment,
    Notification,
    NotificationPreference,
    SchoolPolicy,
    StaffMember,
    Subject,
    Substitution,
    Term,
    TimetableSlot,
)


@dataclass
class Teacher:
    """Server-side identity for one request."""

    staff: StaffMember
    ip: str | None = None
    now: dt.datetime = field(default_factory=lambda: timezone.now())

    @property
    def school(self):
        return self.staff.school

    @cached_property
    def policy(self) -> SchoolPolicy:
        """A school without a policy row gets the cautious defaults."""
        return SchoolPolicy.objects.filter(school=self.school).first() or SchoolPolicy(school=self.school)

    @cached_property
    def zone(self):
        return ZoneInfo(self.policy.timezone)

    @cached_property
    def local_now(self):
        return self.now.astimezone(self.zone)

    @property
    def today(self):
        return self.local_now.date()

    @cached_property
    def term(self):
        return Term.objects.filter(
            school=self.school, starts_on__lte=self.today, ends_on__gte=self.today
        ).first()

    def stamp(self, moment):
        """School-local wall time for the browser: '2026-01-05T09:00'."""
        return moment.astimezone(self.zone).strftime("%Y-%m-%dT%H:%M") if moment else None


def current_teacher(request) -> Teacher:
    staff = StaffMember.objects.select_related("school", "user").filter(user_id=request.user.pk).first()
    if staff is None or staff.school_id != request.user.school_id:
        raise ApiError("staff_record_missing", 403)
    if staff.status != StaffMember.ACTIVE:
        raise ApiError("access_revoked", 403)
    return Teacher(staff, get_client_ip(request))


# --- Classes and subjects ----------------------------------------------------


def allocations(teacher, term=None):
    """Active allocations for a term (default: the current term)."""
    term = term or teacher.term
    if term is None:
        return Allocation.objects.none()
    return (
        Allocation.objects.filter(
            school=teacher.school, staff=teacher.staff, revoked_at__isnull=True, class_section__term=term
        )
        .select_related("class_section", "class_section__term", "subject")
        .order_by("class_section__grade", "class_section__section", "subject__name_en")
    )


def require_class(teacher, class_id) -> ClassSection:
    """The class, if this teacher teaches it this term. Unknown and forbidden look the same."""
    allocation = allocations(teacher).filter(class_section_id=class_id).first()
    if allocation is None:
        raise ApiError("class_not_assigned", 404)
    return allocation.class_section


def require_class_subject(teacher, class_id, subject_id) -> tuple[ClassSection, Subject]:
    allocation = allocations(teacher).filter(class_section_id=class_id, subject_id=subject_id).first()
    if allocation is None:
        raise ApiError("subject_not_assigned", 404)
    return allocation.class_section, allocation.subject


def taught_filter(teacher):
    """Q that keeps rows whose (class, subject) pair is currently allocated to this teacher."""
    pairs = allocations(teacher).values_list("class_section_id", "subject_id")
    query = Q(pk__in=[])
    for class_id, subject_id in pairs:
        query |= Q(class_section_id=class_id, subject_id=subject_id)
    return query & Q(school=teacher.school)


def roster(class_section, on_date):
    """Students enrolled on a date, in register order."""
    enrolled = (
        Enrollment.objects.filter(
            class_section=class_section, school=class_section.school, joined_on__lte=on_date
        )
        .filter(Q(left_on__isnull=True) | Q(left_on__gt=on_date))
        .select_related("student")
        .order_by("student__name_en", "student__code")
    )
    return [enrollment.student for enrollment in enrolled]


def require_student(teacher, student_id):
    """(student, class) when the student is in one of this teacher's classes today."""
    enrollment = (
        Enrollment.objects.filter(
            school=teacher.school,
            student_id=student_id,
            joined_on__lte=teacher.today,
            class_section__in=allocations(teacher).values("class_section"),
        )
        .filter(Q(left_on__isnull=True) | Q(left_on__gt=teacher.today))
        .select_related("student", "class_section")
        .first()
    )
    if enrollment is None:
        raise ApiError("student_not_assigned", 404)
    return enrollment.student, enrollment.class_section


# --- Timetable ---------------------------------------------------------------


@dataclass
class Lesson:
    slot: TimetableSlot
    date: dt.date
    role: str  # own | covered (someone else teaches it) | substitute (I teach it for someone)
    note: str = ""
    other: StaffMember | None = None

    @property
    def mine(self):
        return self.role != "covered"


def lessons(teacher, start, end) -> list[Lesson]:
    """The teacher's timetable between two dates, with substitutions applied."""
    term_slots = TimetableSlot.objects.filter(school=teacher.school).select_related(
        "class_section__term", "subject"
    )
    own = list(
        term_slots.filter(
            staff=teacher.staff,
            class_section__in=allocations(teacher).values("class_section"),
        )
    )
    swaps = (
        Substitution.objects.filter(school=teacher.school, date__range=(start, end))
        .filter(Q(staff=teacher.staff) | Q(slot__staff=teacher.staff))
        .select_related("staff", "slot__staff", "slot__class_section__term", "slot__subject")
    )
    covered = {(swap.slot_id, swap.date): swap for swap in swaps if swap.slot.staff_id == teacher.staff.pk}
    result = []
    day = start
    while day <= end:
        for slot in own:
            term = slot.class_section.term
            if slot.weekday != day.weekday() or not term.starts_on <= day <= term.ends_on:
                continue
            swap = covered.get((slot.pk, day))
            if swap:
                result.append(Lesson(slot, day, "covered", swap.note, swap.staff))
            else:
                result.append(Lesson(slot, day, "own"))
        day += dt.timedelta(days=1)
    for swap in swaps:
        if swap.staff_id == teacher.staff.pk:
            result.append(Lesson(swap.slot, swap.date, "substitute", swap.note, swap.slot.staff))
    return sorted(result, key=lambda lesson: (lesson.date, lesson.slot.starts))


# --- Things every module does ------------------------------------------------


def audit(teacher, action, target, changes=None):
    """Shared audit log. IDs and counts only: never names, marks, reasons or message text."""
    record_audit(
        school=teacher.school,
        actor=teacher.staff.user,
        action=action,
        target=target,
        changes=changes,
        ip=teacher.ip,
    )


def notify(staff, code, link="", **params):
    """In-portal notification, unless the teacher switched this group off in Settings."""
    group = {"notice": "notices", "message": "messages"}.get(code.split("_")[0], "decisions")
    preference = NotificationPreference.objects.filter(user=staff.user_id).first()
    if preference is None or getattr(preference, group):
        Notification.objects.create(school=staff.school, staff=staff, code=code, link=link, params=params)


# --- JSON shapes shared by the endpoints -------------------------------------


def plain(number):
    """Decimal('42.00') -> 42, Decimal('7.50') -> 7.5, None -> None."""
    if number is None:
        return None
    return int(number) if number == int(number) else float(number)


def names(row):
    return {"en": row.name_en, "my": row.name_my or row.name_en}


def class_json(section):
    return {"id": section.pk, "grade": section.grade, "section": section.section, "room": section.room}


def subject_json(subject):
    return {"id": subject.pk, "name": names(subject)}


def student_json(student):
    return {"id": student.pk, "code": student.code, "name": names(student)}


def lesson_json(lesson):
    slot = lesson.slot
    return {
        "slot_id": slot.pk,
        "date": lesson.date,
        "period": slot.period_no,
        "starts": slot.starts.strftime("%H:%M"),
        "ends": slot.ends.strftime("%H:%M"),
        "room": slot.room,
        "class": class_json(slot.class_section),
        "subject": subject_json(slot.subject),
        "role": lesson.role,
        "note": lesson.note,
        "other": names(lesson.other) if lesson.other else None,
    }
