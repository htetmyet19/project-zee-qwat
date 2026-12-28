"""Staff test data. Factories write straight to the database and skip every rule.

``mark`` takes ``school`` from the staff member.
"""

from datetime import date

from apps.staff.models import AttendanceMonthClose, StaffAttendance, StaffMember


def make_staff(
    school,
    staff_code="T-001",
    full_name="Daw Hnin Wai",
    *,
    staff_type="teaching",
    position="Teacher",
    joined_on=date(2020, 1, 6),
    left_on=None,
    is_active=True,
    user=None,
    name_my="",
    phone="09 400 000 001",
):
    return StaffMember.objects.create(
        school=school, staff_code=staff_code, full_name=full_name, name_my=name_my,
        staff_type=staff_type, position=position, joined_on=joined_on, left_on=left_on,
        is_active=is_active, user=user, phone=phone,
    )


def mark(staff, day, status="present", note="", marked_by=None):
    return StaffAttendance.objects.create(
        school=staff.school, staff=staff, date=day, status=status, note=note, marked_by=marked_by,
    )


def close(school, year, month, closed_by=None):
    return AttendanceMonthClose.objects.create(
        school=school, year=year, month=month, closed_by=closed_by,
    )
