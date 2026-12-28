from datetime import date

import pytest
from django.contrib import admin
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.test import RequestFactory
from staff_factories import close, make_staff, mark

from apps.staff.models import AttendanceMonthClose, StaffAttendance, StaffMember


def test_staff_code_unique_per_school_only(school, other_school):
    make_staff(school)
    make_staff(other_school)
    with pytest.raises(IntegrityError):
        make_staff(school, full_name="U Min Thu")


def test_leaving_date_not_before_joined_date(school):
    make_staff(school, joined_on=date(2026, 6, 1), left_on=date(2026, 6, 1))
    with pytest.raises(IntegrityError):
        make_staff(school, "T-002", joined_on=date(2026, 6, 1), left_on=date(2026, 5, 31))


def test_one_mark_per_day_one_close_per_month_and_month_range(school, other_school):
    s = make_staff(school)
    mark(s, date(2026, 12, 1))
    with pytest.raises(IntegrityError), transaction.atomic():
        mark(s, date(2026, 12, 1), "late")
    close(school, 2026, 11)
    close(other_school, 2026, 11)
    with pytest.raises(IntegrityError), transaction.atomic():
        close(school, 2026, 11)
    with pytest.raises(IntegrityError):
        close(school, 2026, 13)


def test_staff_with_marks_is_protected_and_one_login_one_record(school, make_user):
    s = make_staff(school)
    mark(s, date(2026, 12, 1))
    with pytest.raises(ProtectedError):
        s.delete()
    u = make_user("t1@demo.test")
    make_staff(school, "T-002", user=u)
    with pytest.raises(IntegrityError):
        make_staff(school, "T-003", user=u)


def test_status_on_a_day(school):
    s = make_staff(school, left_on=date(2026, 12, 28))
    assert s.status_on(date(2026, 12, 28)) == "active"
    assert s.status_on(date(2026, 12, 29)) == "left"
    off = make_staff(school, "T-002", is_active=False)
    assert off.status_on(date(2026, 12, 28)) == "inactive"


def test_django_admin_keeps_school_dates_and_login_read_only(school):
    rf_request = RequestFactory().get("/")
    obj = make_staff(school)
    staff_admin = admin.site._registry[StaffMember]
    readonly = staff_admin.get_readonly_fields(rf_request, obj)
    assert {"school", "joined_on", "left_on", "user"} <= set(readonly)
    assert list(staff_admin.get_readonly_fields(rf_request, None)) == ["user"]
    assert admin.site._registry[StaffAttendance].has_change_permission(rf_request) is False
    assert admin.site._registry[AttendanceMonthClose].has_change_permission(rf_request) is False
