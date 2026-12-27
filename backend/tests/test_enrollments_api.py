from datetime import date

import pytest
from academic_factories import enrol, make_grade, make_section, make_student, make_year
from django.db import IntegrityError
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.students.models import Enrollment, Student
from apps.students.serializers import EnrollmentSerializer

ENROL = "/api/admin/enrollments/"


def two_years(school):
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g5, g1 = make_grade(school), make_grade(school, "Grade 1", 1)
    return make_section(year, g5, "A"), make_section(year, g1, "A"), make_section(prev, g5, "A")


def test_enrol_takes_year_from_section_and_audits(admin_client, school):
    a, _, _ = two_years(school); s = make_student(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": s.id, "roll_no": 7}, format="json")
    assert r.status_code == 201 and (r.data["academic_year"], r.data["section_name"], r.data["roll_no"]) == (a.academic_year_id, "Grade 5 A", 7)
    assert AuditLog.objects.filter(action="enrollment.created").exists()


def test_student_enrolled_once_per_year(admin_client, school):
    a, b, old = two_years(school); s = make_student(school); enrol(s, a)
    assert admin_client.post(ENROL, {"section": b.id, "student": s.id}, format="json").data == {"student": ["This student is already enrolled in this year."]}
    assert admin_client.post(ENROL, {"section": old.id, "student": s.id}, format="json").status_code == 201


def test_duplicate_enrolment_race_returns_400_detail(admin_client, school, monkeypatch):
    a, _, _ = two_years(school); s = make_student(school); enrol(s, a)
    year = a.academic_year
    monkeypatch.setattr(EnrollmentSerializer, "validate", lambda self, attrs: {**attrs, "academic_year": year, "start_date": year.start_date})
    r = admin_client.post(ENROL, {"section": a.id, "student": s.id}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "This student is already enrolled in this year."}
    assert Enrollment.objects.count() == 1


def test_roll_no_unique_in_section(admin_client, school):
    a, _, _ = two_years(school); enrol(make_student(school, "DPS-0001"), a, roll_no=1)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school, "DPS-0002").id, "roll_no": 1}, format="json")
    assert r.data == {"roll_no": ["This roll number is already used in this section."]}


def test_change_section_only_within_the_same_year(admin_client, school):
    a, b, old = two_years(school); e = enrol(make_student(school), a)
    assert admin_client.patch(f"{ENROL}{e.id}/", {"section": b.id}, format="json").data["section_name"] == "Grade 1 A"
    assert AuditLog.objects.get(action="enrollment.updated").changes == {"section": [a.id, b.id]}
    assert admin_client.patch(f"{ENROL}{e.id}/", {"section": old.id}, format="json").data == {"section": ["Choose a section in the same academic year."]}


def test_inactive_student_cannot_be_enrolled(admin_client, school):
    a, _, _ = two_years(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school, is_active=False).id}, format="json")
    assert r.data == {"student": ["Activate this student before enrolling them."]}


def test_enrolment_rejects_other_school_student_or_section(admin_client, school, other_school):
    a, _, _ = two_years(school); foreign_section = make_section(make_year(other_school), make_grade(other_school))
    r1 = admin_client.post(ENROL, {"section": a.id, "student": make_student(other_school).id}, format="json")
    r2 = admin_client.post(ENROL, {"section": foreign_section.id, "student": make_student(school).id}, format="json")
    assert (r1.status_code, "student" in r1.data, r2.status_code, "section" in r2.data) == (400, True, 400, True)
    assert not Enrollment.objects.exists()


@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_enrolment_is_404(admin_client, other_school, method):
    victim = enrol(make_student(other_school), make_section(make_year(other_school), make_grade(other_school)), roll_no=3)
    assert getattr(admin_client, method)(f"{ENROL}{victim.id}/", {"roll_no": 9}, format="json").status_code == 404
    victim.refresh_from_db(); assert victim.roll_no == 3


def test_enrol_start_date_defaults(admin_client, school, monkeypatch):
    a, b, old = two_years(school)                       # current 2026–2027, previous 2025–2026
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    r1 = admin_client.post(ENROL, {"section": a.id, "student": make_student(school, "DPS-0001").id}, format="json")
    assert (r1.data["start_date"], r1.data["end_date"]) == ("2026-11-02", None)        # the year has started: today
    r2 = admin_client.post(ENROL, {"section": old.id, "student": make_student(school, "DPS-0002").id}, format="json")
    assert r2.data["start_date"] == "2025-06-01"                                        # today is outside that year: its start
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 5, 20))
    r3 = admin_client.post(ENROL, {"section": b.id, "student": make_student(school, "DPS-0003").id}, format="json")
    assert r3.data["start_date"] == "2026-06-01"                                        # the year hasn't started: its start
    assert AuditLog.objects.get(action="enrollment.created", target_id=str(r3.data["id"])).changes["start_date"] == [None, "2026-06-01"]


def test_roll_no_must_be_at_least_one(admin_client, school):
    a, _, _ = two_years(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school).id, "roll_no": 0}, format="json")
    assert r.status_code == 400 and "roll_no" in r.data


def test_inactive_student_can_still_be_marked_as_left(admin_client, school):
    a, _, _ = two_years(school); e = enrol(make_student(school), a)
    Student.objects.filter(pk=e.student_id).update(is_active=False)
    r = admin_client.patch(f"{ENROL}{e.id}/", {"end_date": "2027-01-15"}, format="json")
    assert r.status_code == 200 and r.data["end_date"] == "2027-01-15"          # the active check is create-only


@pytest.mark.parametrize("body,expected", [
    ({"start_date": "2026-05-31"}, {"start_date": ["Dates must be inside the academic year."]}),
    ({"start_date": "2026-06-01", "end_date": "2027-04-01"}, {"end_date": ["Dates must be inside the academic year."]}),
    ({"start_date": "2026-09-01", "end_date": "2026-08-31"}, {"end_date": ["The leaving date can't be before the start date."]}),
])
def test_enrolment_date_rules(admin_client, school, body, expected):
    a, _, _ = two_years(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school).id, **body}, format="json")
    assert r.status_code == 400 and r.data == expected and not Enrollment.objects.exists()


def test_same_day_leaving_is_allowed(admin_client, school):
    a, _, _ = two_years(school)
    body = {"section": a.id, "student": make_student(school).id, "start_date": "2026-09-01", "end_date": "2026-09-01"}
    assert admin_client.post(ENROL, body, format="json").status_code == 201


def test_mark_left_and_undo(admin_client, school):
    a, _, _ = two_years(school); e = enrol(make_student(school), a)
    r = admin_client.patch(f"{ENROL}{e.id}/", {"end_date": "2027-01-15"}, format="json")
    assert r.status_code == 200 and r.data["end_date"] == "2027-01-15"
    assert AuditLog.objects.get(action="enrollment.updated").changes == {"end_date": [None, "2027-01-15"]}
    assert admin_client.patch(f"{ENROL}{e.id}/", {"end_date": None}, format="json").data["end_date"] is None
    e.student.refresh_from_db(); assert e.student.is_active is True            # leaving doesn't deactivate the record


def test_patch_dates_are_checked_against_stored_values(admin_client, school):
    a, _, _ = two_years(school); e = enrol(make_student(school), a, start_date=date(2026, 9, 1))
    r = admin_client.patch(f"{ENROL}{e.id}/", {"end_date": "2026-08-01"}, format="json")
    assert r.data == {"end_date": ["The leaving date can't be before the start date."]}


def test_database_rejects_end_before_start(school):
    a = make_section(make_year(school), make_grade(school))
    with pytest.raises(IntegrityError):
        enrol(make_student(school), a, start_date=date(2026, 9, 1), end_date=date(2026, 8, 1))


def test_year_dates_cannot_shrink_past_its_enrolments(admin_client, school):
    a, _, _ = two_years(school); enrol(make_student(school), a, start_date=date(2026, 6, 1))
    r = admin_client.patch(f"/api/admin/academic-years/{a.academic_year_id}/", {"start_date": "2026-06-02"}, format="json")
    assert r.data == {"detail": "Some terms or enrolments fall outside these dates. Change them first."}


def test_enrolment_rows_carry_burmese_section_label(admin_client, school):
    year = make_year(school); sec = make_section(year, make_grade(school, name_my="ပဉ္စမတန်း"))
    e = enrol(make_student(school), sec)
    assert admin_client.get(f"{ENROL}{e.id}/").data["section_name_my"] == "ပဉ္စမတန်း A"
