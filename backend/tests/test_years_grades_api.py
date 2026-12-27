from datetime import date

import pytest
from academic_factories import make_grade, make_section, make_year
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.academics.models import AcademicYear
from apps.academics.serializers import GradeSerializer
from apps.audit.models import AuditLog

YEARS = "/api/admin/academic-years/"
YEAR = {"name": "2026–2027", "start_date": "2026-06-01", "end_date": "2027-03-31"}


def test_create_year_is_audited_with_json_dates(admin_client, school_admin):
    r = admin_client.post(YEARS, {**YEAR, "is_current": True}, format="json")
    assert r.status_code == 201 and r.data["is_current"] is False          # only set-current sets it
    log = AuditLog.objects.get(action="academic_year.created")
    assert log.actor == school_admin and log.changes["start_date"] == [None, "2026-06-01"]


def test_year_validation_messages(admin_client):
    admin_client.post(YEARS, YEAR, format="json")
    assert admin_client.post(YEARS, YEAR, format="json").data == {"name": ["An academic year with this name already exists."]}
    bad = {**YEAR, "name": "Bad", "end_date": "2026-05-01"}
    assert admin_client.post(YEARS, bad, format="json").data == {"end_date": ["End date must be after the start date."]}


def test_set_current_unsets_previous_and_audits_once(admin_client, school):
    old = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=True)
    new = make_year(school, is_current=False)
    r = admin_client.post(f"{YEARS}{new.id}/set-current/")
    assert r.status_code == 200 and r.data["is_current"] is True
    old.refresh_from_db(); assert old.is_current is False
    admin_client.post(f"{YEARS}{new.id}/set-current/")                     # already current: no-op
    assert AuditLog.objects.filter(action="academic_year.set_current").count() == 1


def test_set_current_locks_the_school_row(admin_client, school):
    year = make_year(school, is_current=False)
    with CaptureQueriesContext(connection) as ctx:
        admin_client.post(f"{YEARS}{year.id}/set-current/")
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)


def test_delete_used_year_is_blocked_and_not_audited(admin_client, school):
    year = make_year(school, is_current=False)
    make_section(year, make_grade(school)); make_section(year, make_grade(school, "Grade 6", 6))
    r = admin_client.delete(f"{YEARS}{year.id}/")
    assert r.status_code == 400
    assert r.data == {"detail": "Can't delete this academic year. It is still used by: sections (2).", "used_by": {"section": 2}}
    assert AcademicYear.objects.filter(pk=year.pk).exists()
    assert not AuditLog.objects.filter(action="academic_year.deleted").exists()


def test_current_year_cannot_be_deleted(admin_client, school):
    year = make_year(school)
    assert admin_client.delete(f"{YEARS}{year.id}/").data == {"detail": "You can't delete the current academic year."}


def test_unused_year_delete_is_audited(admin_client, school):
    year = make_year(school, is_current=False)
    assert admin_client.delete(f"{YEARS}{year.id}/").status_code == 204
    assert AuditLog.objects.get(action="academic_year.deleted").changes["name"] == ["2026–2027", None]


def test_grades_sorted_and_update_audited_only_on_change(admin_client):
    ids = {n: admin_client.post("/api/admin/grades/", {"name": n, "order": o}, format="json").data["id"]
           for n, o in [("Grade 2", 2), ("KG", 0), ("Grade 1", 1)]}
    assert [g["name"] for g in admin_client.get("/api/admin/grades/").data["results"]] == ["KG", "Grade 1", "Grade 2"]
    admin_client.patch(f"/api/admin/grades/{ids['Grade 2']}/", {"name": "Grade Two"}, format="json")
    admin_client.patch(f"/api/admin/grades/{ids['Grade 2']}/", {"name": "Grade Two"}, format="json")
    assert [l.changes for l in AuditLog.objects.filter(action="grade.updated")] == [{"name": ["Grade 2", "Grade Two"]}]


def test_grade_name_unique_per_school_only(admin_client, other_school):
    make_grade(other_school, "KG", 0)
    assert admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json").status_code == 201
    assert admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json").data == {"name": ["A grade with this name already exists."]}


def test_duplicate_name_race_returns_400_detail(admin_client, school, monkeypatch):
    make_grade(school, "KG", 0)
    monkeypatch.setattr(GradeSerializer, "validate", lambda self, attrs: attrs)   # both requests passed validation
    r = admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "A grade with this name already exists."}


@pytest.mark.parametrize("method,suffix", [("get", ""), ("patch", ""), ("delete", ""), ("post", "set-current/")])
def test_other_school_year_is_404(admin_client, other_school, method, suffix):
    victim = make_year(other_school, is_current=False)
    r = getattr(admin_client, method)(f"{YEARS}{victim.id}/{suffix}", {"name": "Hacked"}, format="json")
    assert r.status_code == 404
    victim.refresh_from_db(); assert (victim.name, victim.is_current) == ("2026–2027", False)


@pytest.mark.parametrize("url", [YEARS, "/api/admin/grades/"])
def test_signed_out_401_and_non_admin_403(api_client, make_user, url):
    assert api_client.get(url).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(url).status_code == 403


def test_name_my_is_optional_and_audited(admin_client):
    r = admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json")
    assert r.status_code == 201 and r.data["name_my"] == ""
    admin_client.patch(f"/api/admin/grades/{r.data['id']}/", {"name_my": "သူငယ်တန်း"}, format="json")
    assert AuditLog.objects.get(action="grade.updated").changes == {"name_my": ["", "သူငယ်တန်း"]}
    y = admin_client.post(YEARS, {**YEAR, "name_my": "၂၀၂၆–၂၀၂၇ ပညာသင်နှစ်"}, format="json")
    assert y.data["name_my"] == "၂၀၂၆–၂၀၂၇ ပညာသင်နှစ်"
