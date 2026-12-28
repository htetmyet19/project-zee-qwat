import pytest
from django.contrib import admin
from django.core.management import call_command
from django.db import IntegrityError

from apps.accounts.management.commands._demo_settings import seed_settings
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
