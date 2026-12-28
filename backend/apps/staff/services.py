"""Every write rule for staff records and staff attendance.

Views, the demo seed and any later import call these functions, so the rules
live in one place:

- Every write to marks and every month close runs in one transaction that locks
  the school row first (``lock_school``). A save and a close for one school
  therefore run one after the other, and "is the month closed?" is only asked
  after the lock is held: a save that waited for a close sees it and is refused.
- A closed month is never reopened.
"""

from dataclasses import dataclass
from datetime import date, timedelta

from django.db import IntegrityError, transaction
from django.db.models import Max, Min, Q
from django.utils import timezone

from apps.accounts.models import Role, User
from apps.audit.models import AuditAction
from apps.audit.services import record_audit
from apps.schools.api_base import RuleError
from apps.schools.models import School

from .models import AttendanceMonthClose, MarkStatus, StaffAttendance, StaffMember
from .selectors import month_bounds

STAFF_CODE_TAKEN = "Staff code {code} is already used."
PHONE_INVALID = "Use digits, spaces, + and - only."
LEFT_BEFORE_JOINED = "The leaving date can't be before the joined date."
JOINED_AFTER_FIRST_MARK = "The joined date can't be after this person's first attendance mark ({date})."
LEFT_BEFORE_LAST_MARK = "The leaving date can't be before this person's last attendance mark ({date})."
ACCOUNT_TAKEN = "This login is already linked to another staff member."
UNLINK_FIRST = "Unlink the current login first."
NO_ACCOUNT = "This staff member has no linked login."
FUTURE_DAY = "You can't mark a day in the future."
ROWS_REFUSED = "Nothing was saved. Fix the marked rows and try again."
NOT_EMPLOYED = "{name} wasn't on staff on this day."
INACTIVE = "{name} is inactive. Reactivate them to mark a new day."
DUPLICATE = "{name} is in this save more than once."
NOTE_NEEDS_STATUS = "Choose a status for {name} before adding a note."
ALREADY_CLOSED = "This month is already closed."
CLOSE_TOO_EARLY = "You can close a month on its last day or later."
NOTHING_MARKED = "Nothing is marked in this month yet."

MONTH_NAMES = (
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)

STAFF_LOGIN_ROLES = (Role.FACULTY, Role.FINANCE, Role.SCHOOL_ADMIN)


def month_closed_message(year: int, month: int) -> str:
    return f"{MONTH_NAMES[month - 1]} {year} is closed. Its attendance can't change."


def lock_school(school_id: int) -> School:
    """Lock the school row until the transaction ends. Every mark write and close takes it first."""
    return School.objects.select_for_update().get(pk=school_id)


def _month_closed(school_id: int, year: int, month: int) -> bool:
    return AttendanceMonthClose.objects.filter(school_id=school_id, year=year, month=month).exists()


@dataclass(frozen=True)
class MarkEntry:
    """One row of a day save. ``status=None`` clears the mark."""

    staff: StaffMember
    status: str | None
    note: str = ""


def _mark_changes(before: StaffAttendance | None, after: StaffAttendance | None) -> dict:
    """The audit ``changes`` of one mark: always ``date``, ``status`` and ``note`` as [before, after]."""
    def values(mark):
        return (mark.date.isoformat(), mark.status, mark.note) if mark else (None, None, None)

    return {key: [old, new] for key, old, new in zip(("date", "status", "note"), values(before), values(after))}


def save_day(
    *,
    actor,
    school,
    day: date,
    entries: list[MarkEntry],
    ip: str | None = None,
    audit: bool = True,
) -> int:
    """Save one day's marks for ``school``, all or nothing. Returns the number of marks changed.

    Unchanged entries are skipped and write no audit entry. Any refused row
    refuses the whole save with ``RuleError(ROWS_REFUSED, {"rows": {id: message}})``.
    """
    for e in entries:
        if e.status is not None and e.status not in MarkStatus.values:
            raise ValueError(f"Unknown mark status: {e.status!r}")
    with transaction.atomic():
        if day > timezone.localdate():
            raise RuleError(FUTURE_DAY)
        lock_school(school.pk)
        if _month_closed(school.pk, day.year, day.month):
            raise RuleError(month_closed_message(day.year, day.month))

        ids = {e.staff.pk for e in entries}
        staff_by_id = StaffMember.objects.filter(school=school, pk__in=ids).in_bulk()
        marks = {
            m.staff_id: m
            for m in StaffAttendance.objects.select_for_update().filter(
                school=school, date=day, staff_id__in=ids
            )
        }

        refused: dict[str, str] = {}
        changes: list[tuple[StaffMember, StaffAttendance | None, str | None, str]] = []
        seen: set[int] = set()
        for e in entries:
            staff_id = e.staff.pk
            staff = staff_by_id.get(staff_id)
            name = staff.full_name if staff else e.staff.full_name
            note = (e.note or "").strip()
            existing = marks.get(staff_id)
            if staff_id in seen:
                refused[str(staff_id)] = DUPLICATE.format(name=name)
                continue
            seen.add(staff_id)
            if staff is None:  # another school's record: never written here
                refused[str(staff_id)] = NOT_EMPLOYED.format(name=name)
                continue
            if e.status is None and note:
                refused[str(staff_id)] = NOTE_NEEDS_STATUS.format(name=name)
                continue
            if existing is None and e.status is None:
                continue
            if existing is not None and (existing.status, existing.note) == (e.status, note):
                continue
            if e.status is None:
                changes.append((staff, existing, None, ""))
                continue
            if not staff.employed_on(day):
                refused[str(staff_id)] = NOT_EMPLOYED.format(name=name)
                continue
            if existing is None and not staff.is_active:
                refused[str(staff_id)] = INACTIVE.format(name=name)
                continue
            changes.append((staff, existing, e.status, note))

        if refused:
            raise RuleError(ROWS_REFUSED, {"rows": refused})

        for staff, existing, status, note in changes:
            if status is None:
                if audit:
                    _audit_mark(school, actor, AuditAction.STAFF_ATTENDANCE_DELETED, existing, existing, None, ip)
                existing.delete()
            elif existing is None:
                created = StaffAttendance.objects.create(
                    school=school, staff=staff, date=day, status=status, note=note, marked_by=actor
                )
                if audit:
                    _audit_mark(school, actor, AuditAction.STAFF_ATTENDANCE_CREATED, created, None, created, ip)
            else:
                before = StaffAttendance(date=existing.date, status=existing.status, note=existing.note)
                existing.status, existing.note, existing.marked_by = status, note, actor
                existing.save(update_fields=["status", "note", "marked_by", "updated_at"])
                if audit:
                    _audit_mark(school, actor, AuditAction.STAFF_ATTENDANCE_UPDATED, existing, before, existing, ip)
    return len(changes)


def _audit_mark(school, actor, action, target, before, after, ip) -> None:
    record_audit(
        school=school, actor=actor, action=action, target=target,
        changes=_mark_changes(before, after), ip=ip,
    )


def close_month(
    *, actor, school, year: int, month: int, ip: str | None = None, audit: bool = True
) -> AttendanceMonthClose:
    """Close ``year``-``month`` for ``school``. A closed month is never reopened."""
    first, last = month_bounds(year, month)
    with transaction.atomic():
        lock_school(school.pk)
        if _month_closed(school.pk, year, month):
            raise RuleError(ALREADY_CLOSED)
        if timezone.localdate() < last:
            raise RuleError(CLOSE_TOO_EARLY)
        if not StaffAttendance.objects.filter(school=school, date__range=(first, last)).exists():
            raise RuleError(NOTHING_MARKED)
        row = AttendanceMonthClose.objects.create(school=school, year=year, month=month, closed_by=actor)
        if audit:
            record_audit(
                school=school,
                actor=actor,
                action=AuditAction.STAFF_ATTENDANCE_MONTH_CLOSED,
                target=row,
                changes={"year": [None, year], "month": [None, month]},
                ip=ip,
            )
    return row


def link_account(*, actor, staff: StaffMember, user: User, ip: str | None = None) -> StaffMember:
    """Link ``user`` to ``staff`` and audit ``staff.account_linked``.

    The login row is locked first, then the staff row, so two requests linking
    the same login run one after the other; the one-to-one constraint is the
    backstop. The caller has already checked the login's school, role and
    ``is_active``.
    """
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=user.pk)
        staff = StaffMember.objects.select_for_update().get(pk=staff.pk)
        if staff.user_id is not None:
            raise RuleError(UNLINK_FIRST)
        if StaffMember.objects.filter(user=user).exists():
            raise RuleError(ACCOUNT_TAKEN)
        staff.user = user
        try:
            with transaction.atomic():
                staff.save(update_fields=["user"])
        except IntegrityError as exc:
            raise RuleError(ACCOUNT_TAKEN) from exc
        record_audit(
            school=staff.school,
            actor=actor,
            action=AuditAction.STAFF_ACCOUNT_LINKED,
            target=staff,
            changes={"user": [None, user.email]},
            ip=ip,
        )
    return StaffMember.objects.select_related("user").get(pk=staff.pk)


def unlink_account(*, actor, staff: StaffMember, ip: str | None = None) -> StaffMember:
    """Remove the staff member's login link and audit ``staff.account_unlinked``. The record is kept."""
    with transaction.atomic():
        staff = StaffMember.objects.select_for_update().get(pk=staff.pk)
        if staff.user_id is None:
            raise RuleError(NO_ACCOUNT)
        email = staff.user.email
        staff.user = None
        staff.save(update_fields=["user"])
        record_audit(
            school=staff.school,
            actor=actor,
            action=AuditAction.STAFF_ACCOUNT_UNLINKED,
            target=staff,
            changes={"user": [email, None]},
            ip=ip,
        )
    return StaffMember.objects.select_related("user").get(pk=staff.pk)


def _first_closed_month(school_id: int, start: date, end: date | None) -> tuple[int, int] | None:
    """The earliest closed month of the school that overlaps ``start``..``end`` (``None``: no end)."""
    closes = AttendanceMonthClose.objects.filter(school_id=school_id).filter(
        Q(year__gt=start.year) | Q(year=start.year, month__gte=start.month)
    )
    if end is not None:
        closes = closes.filter(Q(year__lt=end.year) | Q(year=end.year, month__lte=end.month))
    return closes.order_by("year", "month").values_list("year", "month").first()


def check_staff_dates(staff: StaffMember, *, joined_on: date, left_on: date | None) -> dict[str, list[str]]:
    """Field errors for an **update** of ``staff``'s dates; an empty dict when they're fine.

    - ``joined_on`` can't move after the first mark, ``left_on`` not before the last.
    - Otherwise a changed date is refused when a day whose employment it changes
      lies in a closed month (the earliest such month is named). A field whose
      value didn't change changes no days.

    Call it inside the update's transaction, after ``lock_school(staff.school_id)``,
    so a concurrent day save or close can't slip in between the check and the save.
    """
    bounds = StaffAttendance.objects.filter(school_id=staff.school_id, staff=staff).aggregate(
        first=Min("date"), last=Max("date")
    )
    errors: dict[str, list[str]] = {}

    if bounds["first"] is not None and joined_on > bounds["first"]:
        errors["joined_on"] = [JOINED_AFTER_FIRST_MARK.format(date=bounds["first"].isoformat())]
    elif joined_on != staff.joined_on:
        old = staff.joined_on
        closed = _first_closed_month(staff.school_id, min(old, joined_on), max(old, joined_on) - timedelta(days=1))
        if closed:
            errors["joined_on"] = [month_closed_message(*closed)]

    if left_on is not None and bounds["last"] is not None and left_on < bounds["last"]:
        errors["left_on"] = [LEFT_BEFORE_LAST_MARK.format(date=bounds["last"].isoformat())]
    elif left_on != staff.left_on:
        old = staff.left_on
        if old is None or left_on is None:
            start, end = (old or left_on) + timedelta(days=1), None
        else:
            start, end = min(old, left_on) + timedelta(days=1), max(old, left_on)
        closed = _first_closed_month(staff.school_id, start, end)
        if closed:
            errors["left_on"] = [month_closed_message(*closed)]

    return errors
