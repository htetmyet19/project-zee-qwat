"""The admin screens' read models: the staff attendance day sheet and month view.

``selectors.py`` stays the teammate contract (team guide §7c); these build what
the Attendance tab shows and the serializers render. Rows are sorted teaching
staff first, then non-teaching, each by ``full_name``, then ``staff_code``.
"""

from dataclasses import dataclass
from datetime import date, datetime

from django.utils import timezone

from .models import AttendanceMonthClose, StaffAttendance, StaffMember, StaffType
from .selectors import active_staff, month_bounds, month_is_closed, staff_with_month_counts


def _row_order(staff: StaffMember):
    return (staff.staff_type != StaffType.TEACHING, staff.full_name, staff.staff_code, staff.pk)


@dataclass(frozen=True)
class DayRow:
    """One person on the day sheet; ``mark`` is ``None`` when they aren't marked."""

    staff: StaffMember
    mark: StaffAttendance | None

    @property
    def status(self) -> str | None:
        return self.mark.status if self.mark else None

    @property
    def note(self) -> str:
        return self.mark.note if self.mark else ""

    @property
    def marked_by(self):
        return self.mark.marked_by if self.mark else None

    @property
    def updated_at(self) -> datetime | None:
        return self.mark.updated_at if self.mark else None


@dataclass(frozen=True)
class DaySheet:
    date: date
    month_closed: bool
    rows: list[DayRow]


def day_sheet(school, day: date) -> DaySheet:
    """The staff active and employed on ``day``, plus anyone already marked that day.

    A mark never disappears from view, even when its person has since been
    deactivated or has left.
    """
    marks = {
        m.staff_id: m
        for m in StaffAttendance.objects.filter(school=school, date=day).select_related("staff", "marked_by")
    }
    people = {s.pk: s for s in active_staff(school, day)}
    for mark in marks.values():
        people.setdefault(mark.staff_id, mark.staff)
    rows = [DayRow(staff, marks.get(pk)) for pk, staff in people.items()]
    rows.sort(key=lambda row: _row_order(row.staff))
    return DaySheet(date=day, month_closed=month_is_closed(school, day.year, day.month), rows=rows)


@dataclass(frozen=True)
class MonthRow:
    staff: StaffMember
    present: int
    late: int
    absent: int
    leave: int
    marked: int
    gaps: int


@dataclass(frozen=True)
class MonthView:
    year: int
    month: int
    close: AttendanceMonthClose | None
    can_close: bool
    school_days_marked: int
    rows: list[MonthRow]

    @property
    def closed(self) -> bool:
        return self.close is not None

    @property
    def closed_at(self) -> datetime | None:
        return self.close.closed_at if self.close else None

    @property
    def closed_by(self):
        return self.close.closed_by if self.close else None


def month_view(school, year: int, month: int) -> MonthView:
    """Counts per person for ``year``-``month``, the gaps, and whether the month can be closed.

    ``school_days_marked`` is the number of distinct dates in the month on which
    anyone of the school was marked. A person's ``gaps`` are those dates on which
    they were employed but not marked. ``can_close``: not closed, today is the
    month's last day or later, and something is marked.
    """
    first, last = month_bounds(year, month)
    close = (
        AttendanceMonthClose.objects.filter(school=school, year=year, month=month)
        .select_related("closed_by")
        .first()
    )
    marked_days: dict[int, set[date]] = {}
    for staff_id, day in StaffAttendance.objects.filter(school=school, date__range=(first, last)).values_list(
        "staff_id", "date"
    ):
        marked_days.setdefault(staff_id, set()).add(day)
    school_days = set().union(*marked_days.values())

    rows = []
    for staff in staff_with_month_counts(school, year, month):
        counts = (staff.present_count, staff.late_count, staff.absent_count, staff.leave_count)
        own = marked_days.get(staff.pk, set())
        gaps = sum(1 for day in school_days if day not in own and staff.employed_on(day))
        rows.append(MonthRow(staff, *counts, marked=sum(counts), gaps=gaps))
    rows.sort(key=lambda row: _row_order(row.staff))

    return MonthView(
        year=year,
        month=month,
        close=close,
        can_close=close is None and timezone.localdate() >= last and bool(school_days),
        school_days_marked=len(school_days),
        rows=rows,
    )
