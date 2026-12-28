from datetime import date

import pytest
from django.utils import timezone
from staff_factories import close, make_staff, mark

from apps.accounts.models import User
from apps.staff.models import StaffMember
from apps.staff.selectors import (
    active_staff,
    all_staff_attendance_month,
    attendance_for_staff,
    closed_months,
    month_bounds,
    month_is_closed,
    staff_attendance_month,
    staff_for_user,
)

zeros = {"present": 0, "late": 0, "absent": 0, "leave": 0, "marked": 0}


@pytest.fixture(autouse=True)
def today(monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 12, 28))


def names(staff):
    return [s.full_name for s in staff]


def test_staff_for_user(school, make_user):
    linked, free = make_user("t1@demo.test"), make_user("t2@demo.test")
    s = make_staff(school, is_active=False, user=linked)
    assert staff_for_user(linked) == s
    assert staff_for_user(free) is None
    assert staff_for_user(User.objects.create_superuser("su@x.test", "Su", password="x")) is None


def test_active_staff_on_dates(school, other_school):
    make_staff(school, "S-1", "Aye", joined_on=date(2026, 1, 5))
    make_staff(school, "S-2", "Zaw", joined_on=date(2026, 12, 29))
    make_staff(school, "S-3", "Bo", left_on=date(2026, 12, 28))
    make_staff(school, "S-4", "Old", left_on=date(2026, 12, 27))
    make_staff(school, "S-5", "Off", is_active=False)
    make_staff(other_school, "S-6", "Away")
    assert names(active_staff(school)) == ["Aye", "Bo"]
    assert names(active_staff(school, date(2026, 12, 27))) == ["Aye", "Bo", "Old"]


def test_month_helpers_are_none_while_open_and_count_when_closed(school, other_school):
    s = make_staff(school)
    for day, status in [(2, "present"), (3, "late"), (4, "absent"), (5, "leave"), (6, "present")]:
        mark(s, date(2026, 11, day), status)
    close(other_school, 2026, 11)
    assert month_is_closed(school, 2026, 11) is False
    assert staff_attendance_month(s, 2026, 11) is None
    assert all_staff_attendance_month(school, 2026, 11) is None
    close(school, 2026, 11)
    assert month_is_closed(school, 2026, 11) is True
    assert staff_attendance_month(s, 2026, 11) == {"present": 2, "late": 1, "absent": 1, "leave": 1, "marked": 5}


def test_all_staff_lists_employed_or_marked_people_in_one_query(school, other_school, django_assert_max_num_queries):
    aye = make_staff(school, "S-1", "Aye")
    mark(aye, date(2026, 11, 2))
    make_staff(school, "S-2", "Bo")
    cho = make_staff(school, "S-3", "Cho", is_active=False, left_on=date(2026, 11, 3))
    mark(cho, date(2026, 11, 3), "absent")
    make_staff(school, "S-4", "Late", joined_on=date(2026, 12, 1))
    make_staff(school, "S-5", "Early", left_on=date(2026, 10, 31))
    mark(make_staff(other_school, "S-6", "Away"), date(2026, 11, 2))
    close(school, 2026, 11)
    with django_assert_max_num_queries(2):
        result = all_staff_attendance_month(school, 2026, 11)
        rows = [(s.full_name, c) for s, c in result]
    assert rows == [
        ("Aye", {**zeros, "present": 1, "marked": 1}),
        ("Bo", zeros),
        ("Cho", {**zeros, "absent": 1, "marked": 1}),
    ]


def test_month_counts_skip_marks_made_in_another_school(school, other_school):
    moved = make_staff(school, "S-1", "Aye")
    mark(moved, date(2026, 11, 2))
    mark(moved, date(2026, 11, 3), "late")
    StaffMember.objects.filter(pk=moved.pk).update(school=other_school)  # as if moved outside the API
    mark(StaffMember.objects.get(pk=moved.pk), date(2026, 11, 4), "absent")
    close(other_school, 2026, 11)
    assert [(s.full_name, c) for s, c in all_staff_attendance_month(other_school, 2026, 11)] == [
        ("Aye", {**zeros, "absent": 1, "marked": 1})]


def test_closed_month_list_gains_a_back_dated_zero_row(school):
    aye = make_staff(school, "S-1", "Aye")
    mark(aye, date(2026, 11, 2))
    close(school, 2026, 11)
    assert names(s for s, _ in all_staff_attendance_month(school, 2026, 11)) == ["Aye"]
    make_staff(school, "S-009", "Zin", joined_on=date(2020, 1, 6))
    assert [(s.full_name, c) for s, c in all_staff_attendance_month(school, 2026, 11)] == [
        ("Aye", {**zeros, "present": 1, "marked": 1}), ("Zin", zeros)]


def test_closed_months_and_attendance_for_staff(school, other_school):
    for year, month in [(2026, 10), (2026, 11), (2025, 12)]:
        close(school, year, month)
    close(other_school, 2026, 9)
    assert closed_months(school) == [(2026, 11), (2026, 10), (2025, 12)]
    s = make_staff(school)
    for day in (2, 3, 4):
        mark(s, date(2026, 12, day))
    assert [m.date.day for m in attendance_for_staff(s)] == [4, 3, 2]
    assert [m.date.day for m in attendance_for_staff(s, start=date(2026, 12, 3), end=date(2026, 12, 3))] == [3]


@pytest.mark.parametrize(
    "call",
    [
        lambda school, s: month_is_closed(school, 2026, 13),
        lambda school, s: staff_attendance_month(s, 2026, 0),
        lambda school, s: all_staff_attendance_month(school, 2026, 13),
        lambda school, s: month_bounds(2026, 13),
    ],
    ids=["month_is_closed", "staff_attendance_month", "all_staff_attendance_month", "month_bounds"],
)
def test_month_outside_1_to_12_is_a_value_error(school, call):
    s = make_staff(school)
    with pytest.raises(ValueError):
        call(school, s)
