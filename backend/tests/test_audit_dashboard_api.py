from datetime import date

import pytest
from academic_factories import enrol, make_grade, make_section, make_student, make_year
from django.utils import timezone
from freezegun import freeze_time
from rest_framework.test import APIClient

from apps.accounts.models import Role
from apps.audit.models import AuditAction, AuditLog
from apps.audit.services import record_audit

URLS = ["/api/admin/audit-logs/", "/api/admin/dashboard/summary/"]


def test_audit_logs_own_school_with_filters(admin_client, school_admin, make_user, other_school, school):
    u = make_user(email="t@demo.test")
    record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=u)
    record_audit(school=school, actor=school_admin, action=AuditAction.USER_DEACTIVATED, target=school_admin)
    other_admin = make_user(email="a@other.test", school=other_school, role=Role.SCHOOL_ADMIN)
    record_audit(school=other_school, actor=other_admin, action=AuditAction.USER_UPDATED, target=other_admin)
    assert admin_client.get("/api/admin/audit-logs/").data["count"] == 2
    assert admin_client.get(f"/api/admin/audit-logs/?user={u.id}").data["count"] == 1
    row = admin_client.get("/api/admin/audit-logs/?action=user.deactivated").data["results"][0]
    assert row["actor"] == {"id": school_admin.id, "full_name": school_admin.full_name}


def test_dashboard_students_are_active_records_enrolled_this_year(admin_client, school, other_school, make_user, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade = make_grade(school); now, before = make_section(cur, grade), make_section(prev, grade)
    for i in range(3): enrol(make_student(school, f"DPS-{i}"), now)
    enrol(make_student(school, "DPS-6"), now, end_date=date(2026, 10, 31))   # left before today: not counted
    enrol(make_student(school, "DPS-8", is_active=False), now)     # inactive: not counted
    enrol(make_student(school, "DPS-9"), before)                   # last year only: not counted
    make_student(school, "DPS-7")                                  # not enrolled: not counted
    make_user("s@demo.test", role=Role.STUDENT)                    # a login is not a student record
    enrol(make_student(other_school), make_section(make_year(other_school), make_grade(other_school)))
    for i in range(2): make_user(f"f{i}@demo.test", role=Role.FACULTY)
    make_user("off@demo.test", role=Role.FACULTY, is_active=False)              # inactive teacher: not counted (Part 2 rule)
    make_user("x@other.test", role=Role.FACULTY, school=other_school)          # other school: not counted
    make_user("fin@demo.test", role=Role.FINANCE)
    assert admin_client.get("/api/admin/dashboard/summary/").data == {"students": 3, "teachers": 2, "staff": 2}


def test_dashboard_students_zero_without_current_year(admin_client, school):
    enrol(make_student(school), make_section(make_year(school, is_current=False), make_grade(school)))
    assert admin_client.get("/api/admin/dashboard/summary/").data["students"] == 0


@pytest.mark.parametrize("url", URLS)
def test_non_admin_forbidden(make_user, url):
    c = APIClient(); c.force_login(make_user(email="t@demo.test"))
    assert c.get(url).status_code == 403


@pytest.mark.parametrize("url", URLS)
def test_signed_out_is_401(api_client, url):
    assert api_client.get(url).status_code == 401


def test_audit_log_row_shape(admin_client, school_admin, school, make_user):
    u = make_user(email="t@demo.test")
    log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=u,
                       changes={"full_name": ["A", "B"]}, ip="10.0.0.1")
    row = admin_client.get("/api/admin/audit-logs/").data["results"][0]
    assert set(row) == {
        "id", "action", "target_type", "target_id", "target_name", "changes", "ip_address", "created_at", "actor"
    }
    assert (row["id"], row["action"], row["target_type"], row["target_id"], row["changes"], row["ip_address"]) == (
        log.id, "user.updated", "user", str(u.id), {"full_name": ["A", "B"]}, "10.0.0.1"
    )


def test_audit_log_actor_null_when_actor_deleted(admin_client, school, make_user):
    gone = make_user(email="gone@demo.test", role=Role.SCHOOL_ADMIN)
    target = make_user(email="t@demo.test")
    record_audit(school=school, actor=gone, action=AuditAction.USER_UPDATED, target=target)
    gone.delete()
    assert admin_client.get("/api/admin/audit-logs/").data["results"][0]["actor"] is None


def test_audit_logs_newest_first_then_highest_id(admin_client, school_admin, school, make_user):
    u = make_user(email="t@demo.test")
    with freeze_time("2026-01-01 09:00:00"):
        old = record_audit(school=school, actor=school_admin, action=AuditAction.USER_CREATED, target=u)
    with freeze_time("2026-01-02 09:00:00"):
        tie_a = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=u)
        tie_b = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=u)
    ids = [row["id"] for row in admin_client.get("/api/admin/audit-logs/").data["results"]]
    assert ids == [tie_b.id, tie_a.id, old.id]


def test_audit_logs_user_filter_matches_actor_or_target(admin_client, school_admin, school, make_user):
    u = make_user(email="t@demo.test")
    other = make_user(email="o@demo.test")
    as_target = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=u)
    as_actor = record_audit(school=school, actor=u, action=AuditAction.ACCOUNT_SET_UP, target=other)
    record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=other)
    ids = {row["id"] for row in admin_client.get(f"/api/admin/audit-logs/?user={u.id}").data["results"]}
    assert ids == {as_target.id, as_actor.id}


@pytest.mark.parametrize("query, field", [("action=user.exploded", "action"), ("user=abc", "user")])
def test_audit_logs_bad_filter_is_400_field_error(admin_client, query, field):
    r = admin_client.get(f"/api/admin/audit-logs/?{query}")
    assert r.status_code == 400 and field in r.data


def test_audit_logs_are_list_only(admin_client, school_admin, school):
    log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=school_admin)
    assert admin_client.get(f"/api/admin/audit-logs/{log.id}/").status_code == 404
    assert admin_client.post("/api/admin/audit-logs/", {}, format="json").status_code == 405


def test_dashboard_ignores_parents_and_counts_admins_as_staff(admin_client, make_user):
    make_user(email="p@demo.test", role=Role.PARENT)
    make_user(email="a2@demo.test", role=Role.SCHOOL_ADMIN)
    make_user(email="a3@demo.test", role=Role.SCHOOL_ADMIN, is_active=False)
    # The signed-in admin plus a2.
    assert admin_client.get("/api/admin/dashboard/summary/").data == {"students": 0, "teachers": 0, "staff": 2}


def test_audit_log_target_name_is_the_target_users_name(admin_client, school_admin, school, make_user):
    u = make_user(email="t@demo.test", full_name="Daw Target")
    record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=u)
    assert admin_client.get("/api/admin/audit-logs/").data["results"][0]["target_name"] == "Daw Target"


def test_audit_log_target_name_null_for_deleted_or_other_school_user(admin_client, school_admin, school, make_user,
                                                                     other_school):
    gone = make_user(email="gone@demo.test", full_name="Gone User")
    record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=gone)
    gone.delete()
    # A hand-made row pointing at another school's user must never reveal that user's name.
    outsider = make_user(email="x@other.test", school=other_school, full_name="Outsider")
    AuditLog.objects.create(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                            target_type="user", target_id=str(outsider.id))
    # A non-user target whose id happens to match a user in this school.
    AuditLog.objects.create(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                            target_type="school", target_id=str(school_admin.id))
    names = [row["target_name"] for row in admin_client.get("/api/admin/audit-logs/").data["results"]]
    assert names == [None, None, None]


def test_audit_log_target_names_cost_no_query_per_row(admin_client, school_admin, school, make_user,
                                                      django_assert_max_num_queries):
    for i in range(5):
        record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                     target=make_user(email=f"u{i}@demo.test", full_name=f"User {i}"))
    # session + user + count + page, with headroom; a query per row would need at least 9.
    with django_assert_max_num_queries(6):
        rows = admin_client.get("/api/admin/audit-logs/").data["results"]
    assert {row["target_name"] for row in rows} == {f"User {i}" for i in range(5)}
