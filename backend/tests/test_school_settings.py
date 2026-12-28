import pytest
from django.contrib import admin
from django.core.management import call_command
from django.db import IntegrityError, connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.management.commands._demo_settings import seed_settings
from apps.accounts.models import Role
from apps.audit.models import AuditLog
from apps.schools.models import PERIOD_ATTENDANCE_READY, School, SchoolSettings
from apps.schools.selectors import school_days, school_profile, school_settings


def test_school_settings_defaults_without_a_row_and_writes_nothing(school, django_assert_num_queries):
    with django_assert_num_queries(1):
        s = school_settings(school)
    assert s._state.adding and s.pk == school.pk
    assert (s.name_my, s.address_en, s.address_my, s.phone, s.email, s.attendance_mode, s.school_week, s.updated_at) == (
        "", "", "", "", "", "day", "mon_fri", None)
    assert SchoolSettings.objects.count() == 0


def test_school_settings_returns_the_saved_row(school):
    SchoolSettings.objects.create(school=school, name_my="ဒီမို ကျောင်း", school_week="mon_sat")
    s = school_settings(school)
    assert not s._state.adding and (s.name_my, s.school_week) == ("ဒီမို ကျောင်း", "mon_sat") and s.updated_at is not None


def test_school_days_for_both_weeks(school, other_school):
    SchoolSettings.objects.create(school=other_school, school_week="mon_sat")
    assert school_days(school) == (0, 1, 2, 3, 4)
    assert school_days(other_school) == (0, 1, 2, 3, 4, 5)


def test_school_profile_falls_back_to_english(school):
    assert school_profile(school) == {"name": {"en": "Demo School", "my": "Demo School"},
                                      "address": {"en": "", "my": ""}, "phone": "", "email": ""}
    SchoolSettings.objects.create(school=school, name_my="ဒီမို ကျောင်း", address_en="1 Main Road", phone="09 1", email="office@demo.test")
    assert school_profile(school) == {"name": {"en": "Demo School", "my": "ဒီမို ကျောင်း"},
                                      "address": {"en": "1 Main Road", "my": "1 Main Road"}, "phone": "09 1", "email": "office@demo.test"}


def test_helpers_keep_schools_apart(school, other_school):
    SchoolSettings.objects.create(school=other_school, name_my="အခြား", attendance_mode="period", school_week="mon_sat")
    assert (school_settings(school).name_my, school_settings(school).attendance_mode, school_days(school)) == ("", "day", (0, 1, 2, 3, 4))


def test_one_settings_row_per_school_and_no_reverse_accessor(school):
    SchoolSettings.objects.create(school=school)
    with pytest.raises(IntegrityError):
        SchoolSettings.objects.create(school=school)
    assert not hasattr(School, "schoolsettings") and not hasattr(School, "settings")   # related_name="+"


def test_email_is_stored_in_lower_case_on_every_save(school):
    SchoolSettings.objects.create(school=school, email=" Office@Demo.TEST ")    # Django admin writes through save() too
    assert SchoolSettings.objects.get().email == "office@demo.test"


def test_period_attendance_is_locked_and_admin_is_registered():
    assert PERIOD_ATTENDANCE_READY is False
    assert admin.site.is_registered(SchoolSettings)


def test_seed_sets_the_demo_schools_and_is_idempotent(db, settings):
    settings.DEBUG = True
    call_command("seed_demo"); call_command("seed_demo")
    demo, north, e2e = (School.objects.get(code=c) for c in ("demo", "north", "e2e"))
    assert SchoolSettings.objects.count() == 3
    assert school_profile(demo) == {"name": {"en": "Demo Private School", "my": "ဇီးကွက် နမူနာကျောင်း"},
                                    "address": {"en": "Sample Street, Yangon", "my": "နမူနာလမ်း၊ ရန်ကုန်"},
                                    "phone": "09 000 000 000", "email": "office@demo.zeeqwat.test"}
    assert school_profile(north)["email"] == "office@north.zeeqwat.test" and school_profile(north)["name"]["my"] != "North Demo School"
    assert (school_days(demo), school_days(north), school_days(e2e)) == ((0, 1, 2, 3, 4), (0, 1, 2, 3, 4, 5), (0, 1, 2, 3, 4))
    assert {school_settings(s).attendance_mode for s in (demo, north, e2e)} == {"day"}


def test_seed_resets_the_e2e_school(db, settings):
    settings.DEBUG = True
    call_command("seed_demo")
    e2e = School.objects.get(code="e2e")
    SchoolSettings.objects.filter(school=e2e).update(name_my="x", address_en="y", phone="1", email="a@b.test", attendance_mode="period", school_week="mon_sat")
    School.objects.filter(pk=e2e.pk).update(name="Renamed by a test")
    call_command("seed_demo")
    e2e.refresh_from_db(); s = school_settings(e2e)
    assert e2e.name == "E2E Test School"
    assert (s.name_my, s.address_en, s.address_my, s.phone, s.email, s.attendance_mode, s.school_week) == ("", "", "", "", "", "day", "mon_fri")


def test_seed_settings_refuses_a_school_that_is_not_the_e2e_school(db):
    demo, north = School.objects.create(name="D", code="demo"), School.objects.create(name="N", code="north")
    real = School.objects.create(name="Real School", code="real")
    SchoolSettings.objects.create(school=real, phone="09 555")
    with pytest.raises(ValueError, match="E2E Test School"):
        seed_settings(demo, north, real)
    assert school_settings(real).phone == "09 555"
    assert not SchoolSettings.objects.filter(school__in=[demo, north]).exists()   # refused before any write


# --- API: GET/PATCH /api/admin/school-settings/ (Task 2) ----------------------

URL = "/api/admin/school-settings/"
DEFAULTS = {"code": "demo", "name": "Demo School", "name_my": "", "address_en": "", "address_my": "", "phone": "", "email": "",
            "attendance_mode": "day", "school_week": "mon_fri", "period_attendance_ready": False, "updated_at": None}
LOCKED = "Per-period attendance needs the timetable, which isn't built yet."


def test_signed_out_gets_401(api_client):
    assert api_client.get(URL).status_code == 401 and api_client.patch(URL, {}, format="json").status_code == 401


@pytest.mark.parametrize("role", [Role.FACULTY, Role.FINANCE, Role.STUDENT, Role.PARENT, Role.SUPER_ADMIN])
def test_other_roles_get_403(api_client, make_user, role):
    extra = {"school": None} if role == Role.SUPER_ADMIN else {}
    api_client.force_login(make_user("x@demo.test", role=role, **extra))
    assert api_client.get(URL).status_code == 403 and api_client.patch(URL, {"phone": "1"}, format="json").status_code == 403


def test_put_and_delete_are_not_allowed(admin_client):
    assert admin_client.put(URL, DEFAULTS, format="json").status_code == 405 and admin_client.delete(URL).status_code == 405


def test_get_without_a_row_returns_defaults(admin_client):
    r = admin_client.get(URL)
    assert r.status_code == 200 and r.data == DEFAULTS and SchoolSettings.objects.count() == 0


def test_first_patch_creates_the_row_and_saves_the_name(admin_client, school):
    r = admin_client.patch(URL, {"name": "  Demo High School ", "name_my": "ဒီမို အထက်တန်းကျောင်း",
                                 "phone": " 09 123 456 789 ", "email": "Office@Demo.TEST"}, format="json")
    assert r.status_code == 200
    assert (r.data["name"], r.data["phone"], r.data["email"]) == ("Demo High School", "09 123 456 789", "office@demo.test")
    assert r.data["updated_at"] is not None
    school.refresh_from_db()
    assert school.name == "Demo High School" and SchoolSettings.objects.get().pk == school.pk
    before = SchoolSettings.objects.get().updated_at
    admin_client.patch(URL, {"name": "Demo School 2"}, format="json")      # only the name changes: the row is saved too
    assert SchoolSettings.objects.get().updated_at > before
    admin_client.patch(URL, {"school_week": "mon_sat"}, format="json")
    assert SchoolSettings.objects.count() == 1 and school_settings(school).name_my == "ဒီမို အထက်တန်းကျောင်း"   # partial


@pytest.mark.parametrize("body", [{"name": ""}, {"name": "   "}, {"name": "x" * 201}, {"phone": None}, {"email": "not-an-email"}, {"attendance_mode": "weekly"},
                                  {"school_week": "sun_thu"}, {"phone": "1" * 41}, {"address_en": "a" * 251}, {"name_my": "မ" * 201}])
def test_invalid_values_are_refused(admin_client, school, body):
    r = admin_client.patch(URL, body, format="json")
    assert r.status_code == 400 and list(r.data) == list(body)
    school.refresh_from_db()
    assert school.name == "Demo School" and SchoolSettings.objects.count() == 0


def test_period_is_refused_while_locked(admin_client):
    r = admin_client.patch(URL, {"attendance_mode": "period"}, format="json")
    assert r.status_code == 400 and r.data == {"attendance_mode": [LOCKED]}


def test_period_is_accepted_when_the_timetable_is_ready(admin_client, monkeypatch):
    monkeypatch.setattr("apps.schools.models.PERIOD_ATTENDANCE_READY", True)
    r = admin_client.patch(URL, {"attendance_mode": "period"}, format="json")
    assert r.status_code == 200 and r.data["attendance_mode"] == "period" and r.data["period_attendance_ready"] is True


def test_a_stored_period_value_can_be_sent_back_unchanged(admin_client, school):
    SchoolSettings.objects.create(school=school, attendance_mode="period")       # set in Django admin on a dev database
    r = admin_client.patch(URL, {"attendance_mode": "period", "school_week": "mon_sat"}, format="json")
    assert r.status_code == 200 and (r.data["attendance_mode"], r.data["school_week"]) == ("period", "mon_sat")


def test_code_and_is_active_cannot_be_changed(admin_client, school):
    r = admin_client.patch(URL, {"code": "hacked", "is_active": False, "name_my": "ဒီမို"}, format="json")
    school.refresh_from_db()
    assert r.status_code == 200 and r.data["code"] == "demo" and (school.code, school.is_active) == ("demo", True)


def test_each_school_sees_and_edits_only_its_own(admin_client, make_user, school, other_school):
    SchoolSettings.objects.create(school=other_school, phone="09 9")
    admin_client.patch(URL, {"name": "Changed", "phone": "09 1"}, format="json")
    other_school.refresh_from_db()
    assert (other_school.name, school_settings(other_school).phone) == ("Other School", "09 9")
    other = APIClient(); other.force_login(make_user("admin@other.test", role=Role.SCHOOL_ADMIN, school=other_school))
    assert {k: other.get(URL).data[k] for k in ("code", "name", "phone")} == {"code": "other", "name": "Other School", "phone": "09 9"}


def test_patch_audits_only_the_changed_fields(admin_client, school, school_admin):
    SchoolSettings.objects.create(school=school, phone="09 1")
    admin_client.patch(URL, {"name": "Demo High School", "phone": "09 1", "school_week": "mon_sat"}, format="json")
    log = AuditLog.objects.get()
    assert (log.action, log.target_type, log.target_id, log.actor, log.school) == (
        "school_settings.updated", "schoolsettings", str(school.pk), school_admin, school)
    assert log.changes == {"name": ["Demo School", "Demo High School"], "school_week": ["mon_fri", "mon_sat"]}


def test_noop_patch_writes_no_audit_and_no_row(admin_client, school):
    assert admin_client.patch(URL, {"name": " Demo School ", "attendance_mode": "day", "email": ""}, format="json").status_code == 200
    assert (AuditLog.objects.count(), SchoolSettings.objects.count()) == (0, 0)
    SchoolSettings.objects.create(school=school, email="office@demo.test")
    assert admin_client.patch(URL, {"email": " Office@Demo.TEST "}, format="json").data["email"] == "office@demo.test"
    assert AuditLog.objects.count() == 0


def test_save_locks_the_school_row(admin_client):
    with CaptureQueriesContext(connection) as ctx:
        admin_client.patch(URL, {"phone": "09 1"}, format="json")
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)


def test_me_includes_the_burmese_school_name(admin_client, school):
    assert admin_client.get("/api/auth/me/").data["school"] == {"id": school.id, "name": "Demo School", "name_my": ""}
    SchoolSettings.objects.create(school=school, name_my="ဒီမို ကျောင်း")
    assert admin_client.get("/api/auth/me/").data["school"]["name_my"] == "ဒီမို ကျောင်း"
