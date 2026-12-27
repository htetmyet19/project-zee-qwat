from datetime import date

import pytest
from academic_factories import make_term, make_year
from django.contrib.auth.models import AnonymousUser
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient, APIRequestFactory

from apps.academics.models import Term
from apps.academics.serializers import TermSerializer
from apps.audit.models import AuditLog

TERMS = "/api/admin/terms/"
YEARS = "/api/admin/academic-years/"


def term_body(year, **kw):
    return {"academic_year": year.id, "name": "Term 1", "name_my": "ပထမ စာသင်ကာလ", "start_date": "2026-06-01", "end_date": "2026-09-30", **kw}


def test_create_terms_listed_by_start_and_audited(admin_client, school):
    year = make_year(school)
    r = admin_client.post(TERMS, term_body(year, name="Term 2", name_my="", start_date="2026-10-01", end_date="2026-12-31"), format="json")
    assert r.status_code == 201 and r.data["name_my"] == ""
    admin_client.post(TERMS, term_body(year), format="json")
    rows = admin_client.get(f"{TERMS}?academic_year={year.id}").data["results"]
    assert [t["name"] for t in rows] == ["Term 1", "Term 2"]
    assert rows[0] == {"id": rows[0]["id"], "academic_year": year.id, "name": "Term 1", "name_my": "ပထမ စာသင်ကာလ", "start_date": "2026-06-01", "end_date": "2026-09-30"}
    assert {l.changes["start_date"][1] for l in AuditLog.objects.filter(action="term.created")} == {"2026-06-01", "2026-10-01"}


def test_a_year_may_have_no_terms(admin_client, school):
    year = make_year(school)
    assert admin_client.get(f"{TERMS}?academic_year={year.id}").data["count"] == 0


@pytest.mark.parametrize("body,expected", [
    ({"end_date": "2026-06-01"}, {"end_date": ["End date must be after the start date."]}),
    ({"start_date": "2026-05-31"}, {"start_date": ["Dates must be inside the academic year."]}),
    ({"end_date": "2027-04-01"}, {"end_date": ["Dates must be inside the academic year."]}),
])
def test_term_date_rules(admin_client, school, body, expected):
    r = admin_client.post(TERMS, term_body(make_year(school), **body), format="json")
    assert r.status_code == 400 and r.data == expected and not Term.objects.exists()


def test_term_name_unique_per_year(admin_client, school):
    year = make_year(school); make_term(year)
    r = admin_client.post(TERMS, term_body(year, start_date="2026-10-01", end_date="2026-12-31"), format="json")
    assert r.data == {"name": ["This year already has a term with this name."]}


def test_terms_of_a_year_cannot_overlap(admin_client, school):
    year = make_year(school); make_term(year)                                  # 1 Jun – 30 Sep 2026
    clash = term_body(year, name="Term 2", start_date="2026-09-30", end_date="2026-12-31")
    assert admin_client.post(TERMS, clash, format="json").data == {"start_date": ["This term overlaps another term in this year."]}
    ok = term_body(year, name="Term 2", start_date="2026-10-01", end_date="2026-12-31")
    assert admin_client.post(TERMS, ok, format="json").status_code == 201


def test_term_edit_does_not_clash_with_itself_and_is_audited(admin_client, school):
    term = make_term(make_year(school))
    r = admin_client.patch(f"{TERMS}{term.id}/", {"end_date": "2026-10-15"}, format="json")
    assert r.status_code == 200
    assert AuditLog.objects.get(action="term.updated").changes == {"end_date": ["2026-09-30", "2026-10-15"]}


def test_term_overlap_race_is_rechecked_under_the_year_lock(admin_client, school, monkeypatch):
    year = make_year(school); make_term(year)
    monkeypatch.setattr(TermSerializer, "validate", lambda self, attrs: attrs)   # both requests passed validation
    with CaptureQueriesContext(connection) as ctx:
        r = admin_client.post(TERMS, term_body(year, name="Term 2"), format="json")
    assert r.status_code == 400 and r.data == {"detail": "This term overlaps another term in this year."}
    assert any("FOR UPDATE" in q["sql"] and "academics_academicyear" in q["sql"] for q in ctx.captured_queries)
    assert Term.objects.count() == 1 and not AuditLog.objects.filter(action="term.created").exists()


def test_term_year_is_fixed_after_create(admin_client, school):
    term = make_term(make_year(school))
    other = make_year(school, "2027–2028", date(2027, 6, 1), date(2028, 3, 31), is_current=False)
    r = admin_client.patch(f"{TERMS}{term.id}/", {"academic_year": other.id}, format="json")
    assert r.status_code == 200
    term.refresh_from_db(); assert term.academic_year_id != other.id


def test_scoped_serializer_without_a_request_has_empty_querysets(school):
    make_year(school)
    assert TermSerializer().fields["academic_year"].queryset.count() == 0          # no context, as in extend_schema
    anon = APIRequestFactory().get("/"); anon.user = AnonymousUser()
    assert TermSerializer(context={"request": anon}).fields["academic_year"].queryset.count() == 0


def test_term_rejects_other_school_year(admin_client, other_school):
    r = admin_client.post(TERMS, term_body(make_year(other_school)), format="json")
    assert r.status_code == 400 and "academic_year" in r.data and not Term.objects.exists()


def test_delete_term_is_audited_and_a_year_with_terms_is_blocked(admin_client, school):
    year = make_year(school, is_current=False); term = make_term(year)
    r = admin_client.delete(f"{YEARS}{year.id}/")
    assert r.data == {"detail": "Can't delete this academic year. It is still used by: terms (1).", "used_by": {"term": 1}}
    assert admin_client.delete(f"{TERMS}{term.id}/").status_code == 204
    assert AuditLog.objects.get(action="term.deleted").changes["name"] == ["Term 1", None]


def test_year_dates_cannot_shrink_past_its_terms(admin_client, school):
    year = make_year(school); make_term(year)                                  # 1 Jun – 30 Sep 2026
    r = admin_client.patch(f"{YEARS}{year.id}/", {"start_date": "2026-07-01"}, format="json")
    assert r.data == {"detail": "Some terms or enrolments fall outside these dates. Change them first."}
    year.refresh_from_db(); assert year.start_date == date(2026, 6, 1)
    assert admin_client.patch(f"{YEARS}{year.id}/", {"end_date": "2027-02-28"}, format="json").status_code == 200


@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_term_is_404(admin_client, other_school, method):
    victim = make_term(make_year(other_school))
    assert getattr(admin_client, method)(f"{TERMS}{victim.id}/", {"name": "Hacked"}, format="json").status_code == 404
    victim.refresh_from_db(); assert victim.name == "Term 1"


def test_signed_out_401_and_non_admin_403(api_client, make_user):
    assert api_client.get(TERMS).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(TERMS).status_code == 403
