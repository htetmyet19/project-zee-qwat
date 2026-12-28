"""Read helpers over staff records and staff attendance: the teammate contract (team guide §7c).

Every helper filters by school. "Today" is ``timezone.localdate()``. Month
counts are a dict ``{"present", "late", "absent", "leave", "marked"}`` where
``marked`` is their sum. Month helpers raise ``ValueError`` for a month outside
1–12. Payroll-facing month helpers return ``None`` while the month is open.
"""

import calendar
from datetime import date

from django.db.models import Count, Q, QuerySet
from django.utils import timezone

from .models import AttendanceMonthClose, MarkStatus, StaffAttendance, StaffMember

COUNT_KEYS = ("present", "late", "absent", "leave")


def month_bounds(year: int, month: int) -> tuple[date, date]:
    """The first and last day of ``year``-``month``."""
    if not 1 <= month <= 12:
        raise ValueError(f"Month must be 1–12, not {month}.")
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def _counts(present: int, late: int, absent: int, leave: int) -> dict[str, int]:
    return {
        "present": present, "late": late, "absent": absent, "leave": leave,
        "marked": present + late + absent + leave,
    }


def staff_for_user(user) -> StaffMember | None:
    """The staff record linked to this login in the login's school, active or not; ``None`` otherwise."""
    school_id = getattr(user, "school_id", None)
    if school_id is None:
        return None
    return StaffMember.objects.filter(school_id=school_id, user=user).first()


def active_staff(school, on_date: date | None = None) -> QuerySet[StaffMember]:
    """Active staff employed on ``on_date`` (default today), by name."""
    day = on_date or timezone.localdate()
    return (
        StaffMember.objects.filter(school=school, is_active=True, joined_on__lte=day)
        .filter(Q(left_on__isnull=True) | Q(left_on__gte=day))
        .order_by("full_name", "staff_code")
    )


def month_is_closed(school, year: int, month: int) -> bool:
    month_bounds(year, month)
    return AttendanceMonthClose.objects.filter(school=school, year=year, month=month).exists()


def staff_attendance_month(staff, year: int, month: int) -> dict | None:
    """One person's counts for a **closed** month; ``None`` while the month is open."""
    first, last = month_bounds(year, month)
    if not month_is_closed(staff.school_id, year, month):
        return None
    totals = StaffAttendance.objects.filter(
        school_id=staff.school_id, staff=staff, date__range=(first, last)
    ).aggregate(**{key: Count("pk", filter=Q(status=key)) for key in COUNT_KEYS})
    return _counts(**totals)


def staff_with_month_counts(school, year: int, month: int) -> QuerySet[StaffMember]:
    """Admin screens only; not in §7c.

    The month's people (employed on at least one day of it, or marked in it;
    ``is_active`` ignored), by name, annotated ``present_count``, ``late_count``,
    ``absent_count`` and ``leave_count`` for the month.
    """
    first, last = month_bounds(year, month)
    marked_in_month = StaffAttendance.objects.filter(school=school, date__range=(first, last)).values("staff_id")
    # ``attendance__school`` too: a mark counts only in the school it was made in.
    in_range = Q(attendance__school=school, attendance__date__range=(first, last))
    return (
        StaffMember.objects.filter(school=school)
        .filter(
            (Q(joined_on__lte=last) & (Q(left_on__isnull=True) | Q(left_on__gte=first)))
            | Q(pk__in=marked_in_month)
        )
        .annotate(
            present_count=Count("attendance", filter=in_range & Q(attendance__status=MarkStatus.PRESENT)),
            late_count=Count("attendance", filter=in_range & Q(attendance__status=MarkStatus.LATE)),
            absent_count=Count("attendance", filter=in_range & Q(attendance__status=MarkStatus.ABSENT)),
            leave_count=Count("attendance", filter=in_range & Q(attendance__status=MarkStatus.LEAVE)),
        )
        .order_by("full_name", "staff_code", "pk")
    )


def all_staff_attendance_month(school, year: int, month: int) -> list[tuple[StaffMember, dict]] | None:
    """Counts for everyone of the month (see ``staff_with_month_counts``) in one counts query.

    ``None`` while the month is open. Zeros where nothing was marked.
    """
    month_bounds(year, month)
    if not month_is_closed(school, year, month):
        return None
    return [
        (s, _counts(s.present_count, s.late_count, s.absent_count, s.leave_count))
        for s in staff_with_month_counts(school, year, month)
    ]


def closed_months(school) -> list[tuple[int, int]]:
    """``(year, month)`` pairs of the school's closed months, newest first."""
    return list(
        AttendanceMonthClose.objects.filter(school=school)
        .order_by("-year", "-month")
        .values_list("year", "month")
    )


def attendance_for_staff(staff, start: date | None = None, end: date | None = None) -> QuerySet[StaffAttendance]:
    """One person's marks, newest first; ``start``/``end`` inclusive; open months included."""
    marks = StaffAttendance.objects.filter(school_id=staff.school_id, staff=staff)
    if start is not None:
        marks = marks.filter(date__gte=start)
    if end is not None:
        marks = marks.filter(date__lte=end)
    return marks.order_by("-date")
