from datetime import date

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from staff_factories import close, make_staff, mark

from apps.accounts.models import Role
from apps.audit.models import AuditLog
from apps.staff.models import StaffAttendance

DAY = "/api/admin/staff-attendance/day/"
MONTH = "/api/admin/staff-attendance/month/"
CLOSE = "/api/admin/staff-attendance/month/close/"


@pytest.fixture(autouse=True)
def today(monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 12, 28))


@pytest.fixture
def put(admin_client):
    def _put(body):
        return admin_client.put(DAY, body, format="json")

    return _put


def names(rows):
    return [row["staff"]["full_name"] for row in rows]


def test_day_sheet_defaults_to_today_and_lists_teaching_staff_first(admin_client, school):
    make_staff(school, "S-001", "Aung Naing", staff_type="non_teaching")
    make_staff(school, "T-002", "Zaw Lin")
    aye = make_staff(school, "T-001", "Aye Aye")
    make_staff(school, "S-002", "Later", staff_type="non_teaching", joined_on=date(2026, 12, 29))
    make_staff(school, "S-003", "Off", staff_type="non_teaching", is_active=False)
    r = admin_client.get(DAY)
    assert r.status_code == 200
    assert (r.data["date"], r.data["month_closed"]) == ("2026-12-28", False)
    assert names(r.data["rows"]) == ["Aye Aye", "Zaw Lin", "Aung Naing"]
    assert r.data["rows"][0] == {
        "staff": {"id": aye.id, "staff_code": "T-001", "full_name": "Aye Aye", "name_my": "", "position": "Teacher",
                  "position_my": "", "staff_type": "teaching", "is_active": True},
        "status": None, "note": "", "marked_by": None, "updated_at": None,
    }


def test_day_sheet_keeps_marked_people_who_are_no_longer_active(admin_client, school, school_admin):
    off = make_staff(school, "S-001", "Off", is_active=False, left_on=date(2026, 12, 22))
    mark(off, date(2026, 12, 21), "late", marked_by=school_admin)
    row = admin_client.get(f"{DAY}?date=2026-12-21").data["rows"][0]
    assert (row["staff"]["full_name"], row["staff"]["is_active"], row["status"], row["marked_by"]) == (
        "Off", False, "late", {"id": school_admin.id, "full_name": "Demo Admin"})


def test_day_query_errors(admin_client):
    assert admin_client.get(f"{DAY}?date=2026-12-29").data == {"date": ["You can't mark a day in the future."]}
    r = admin_client.get(f"{DAY}?date=28-12-2026")
    assert r.status_code == 400 and "date" in r.data


def test_put_day_saves_and_returns_the_fresh_sheet(school, put):
    a = make_staff(school, "T-001", "Aye Aye"); b = make_staff(school, "S-001", "Bo", staff_type="non_teaching")
    r = put({"date": "2026-12-28", "entries": [
        {"staff": a.id, "status": "present"}, {"staff": b.id, "status": "absent", "note": " Flat tyre "}]})
    assert r.status_code == 200
    assert [(x["status"], x["note"]) for x in r.data["rows"]] == [("present", ""), ("absent", "Flat tyre")]
    assert r.data["rows"][1]["marked_by"]["full_name"] == "Demo Admin"
    assert AuditLog.objects.filter(action="staff_attendance.created").count() == 2
    r = put({"date": "2026-12-28", "entries": [{"staff": a.id, "status": "present"}, {"staff": b.id, "status": None}]})
    assert [x["status"] for x in r.data["rows"]] == ["present", None]
    assert AuditLog.objects.filter(action="staff_attendance.deleted").count() == 1
    assert AuditLog.objects.filter(action="staff_attendance.updated").count() == 0      # the unchanged entry


def test_put_day_refusals(admin_client, school, other_school, put):
    s = make_staff(school, "T-001", "Aye Aye"); off = make_staff(school, "S-001", "Off", is_active=False)
    assert put({"date": "2026-12-29", "entries": [{"staff": s.id, "status": "present"}]}).data == {"detail": "You can't mark a day in the future."}
    mark(s, date(2026, 11, 2)); close(school, 2026, 11)
    for status in ("late", None):
        assert put({"date": "2026-11-02", "entries": [{"staff": s.id, "status": status}]}).data == {
            "detail": "November 2026 is closed. Its attendance can't change."}
    assert StaffAttendance.objects.get(staff=s).status == "present"
    r = put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "present"}, {"staff": make_staff(other_school).id, "status": "present"}]})
    # DRF 3.18 lists errors by index (LIST_SERIALIZER_ERRORS_AS_DICT): entry 0 is fine, entry 1's staff is refused
    assert r.status_code == 400 and list(r.data["entries"]) == [1] and "staff" in r.data["entries"][1]
    r = put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "present"}, {"staff": off.id, "status": "present"}]})
    assert r.data == {"detail": "Nothing was saved. Fix the marked rows and try again.", "rows": {str(off.id): "Off is inactive. Reactivate them to mark a new day."}}
    assert "entries" in put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "away"}]}).data
    assert "entries" in put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "late", "note": "x" * 201}]}).data
    assert "entries" in put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "late"}] * 501}).data
    assert not StaffAttendance.objects.filter(date=date(2026, 12, 28)).exists()


def test_month_view_counts_gaps_and_can_close(admin_client, school):
    a = make_staff(school, "T-001", "Aye Aye"); b = make_staff(school, "S-001", "Bo", staff_type="non_teaching", joined_on=date(2026, 11, 4))
    for d, status in [(2, "present"), (3, "late"), (4, "present"), (5, "leave")]: mark(a, date(2026, 11, d), status)
    mark(b, date(2026, 11, 5), "absent")
    r = admin_client.get(f"{MONTH}?year=2026&month=11").data
    assert {k: r[k] for k in ("year", "month", "closed", "closed_at", "closed_by", "can_close", "school_days_marked")} == {
        "year": 2026, "month": 11, "closed": False, "closed_at": None, "closed_by": None, "can_close": True, "school_days_marked": 4}
    assert [(x["staff"]["full_name"], x["present"], x["late"], x["absent"], x["leave"], x["marked"], x["gaps"]) for x in r["rows"]] == [
        ("Aye Aye", 2, 1, 0, 1, 4, 0), ("Bo", 0, 0, 1, 0, 1, 1)]             # Bo was on staff on 4 and 5 Nov, marked on one
    now = admin_client.get(MONTH).data
    assert (now["year"], now["month"], now["can_close"], now["school_days_marked"]) == (2026, 12, False, 0)
    assert [x["marked"] for x in now["rows"]] == [0, 0]                       # employed people show with zeros


def test_month_query_errors(admin_client):
    assert "month" in admin_client.get(f"{MONTH}?year=2026&month=13").data
    assert "year" in admin_client.get(f"{MONTH}?year=abc&month=11").data


def test_close_month_endpoint(admin_client, school, school_admin):
    s = make_staff(school); mark(s, date(2026, 11, 2))
    r = admin_client.post(CLOSE, {"year": 2026, "month": 11}, format="json")
    assert r.status_code == 200 and (r.data["closed"], r.data["can_close"]) == (True, False)
    assert r.data["closed_by"] == {"id": school_admin.id, "full_name": "Demo Admin"} and r.data["closed_at"]
    assert admin_client.post(CLOSE, {"year": 2026, "month": 11}, format="json").data == {"detail": "This month is already closed."}
    assert admin_client.post(CLOSE, {"year": 2026, "month": 12}, format="json").data == {"detail": "You can close a month on its last day or later."}
    assert admin_client.post(CLOSE, {"year": 2026, "month": 10}, format="json").data == {"detail": "Nothing is marked in this month yet."}
    assert admin_client.get(f"{DAY}?date=2026-11-02").data["month_closed"] is True
    assert "month" in admin_client.post(CLOSE, {"year": 2026}, format="json").data
    assert AuditLog.objects.filter(action="staff_attendance.month_closed").count() == 1


def test_attendance_never_crosses_schools(admin_client, other_school):
    theirs = make_staff(other_school); mark(theirs, date(2026, 11, 2)); close(other_school, 2026, 11)
    r = admin_client.get(f"{MONTH}?year=2026&month=11").data
    assert (r["closed"], r["school_days_marked"], r["rows"]) == (False, 0, [])
    assert admin_client.get(f"{DAY}?date=2026-11-02").data["rows"] == []


@pytest.mark.parametrize("role", [Role.FINANCE, Role.FACULTY, Role.STUDENT, Role.PARENT])
@pytest.mark.parametrize("method,url", [("get", DAY), ("put", DAY), ("get", MONTH), ("post", CLOSE)])
def test_signed_out_401_and_other_roles_403(api_client, make_user, method, url, role):
    assert getattr(api_client, method)(url, format="json").status_code == 401
    c = APIClient(); c.force_login(make_user("u@demo.test", role=role))
    assert getattr(c, method)(url, format="json").status_code == 403
