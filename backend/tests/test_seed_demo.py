from datetime import date

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError
from django.db.models import Count

from apps.academics.models import AcademicYear, Grade, Section, Subject, TeachingAssignment, Term
from apps.academics.selectors import current_academic_year, terms_for_year
from apps.accounts.management.commands.seed_demo import DEMO_PASSWORD
from apps.accounts.models import Role, User
from apps.schools.models import School
from apps.students.models import Enrollment, Guardian, GuardianLink, Student
from apps.students.selectors import (
    children_for_parent,
    enrolled_student_count,
    fee_payer,
    guardian_contacts,
    siblings,
    student_for_user,
)


def test_seed_demo_creates_schools_and_accounts(db, settings):
    settings.DEBUG = True
    call_command("seed_demo")
    demo = School.objects.get(code="demo")
    admin = User.objects.get(email="admin@demo.zeeqwat.test")
    assert admin.role == Role.SCHOOL_ADMIN and admin.school == demo and admin.check_password(DEMO_PASSWORD)
    counts = {r: demo.users.filter(role=r).count() for r in (Role.STUDENT, Role.FACULTY, Role.FINANCE, Role.PARENT)}
    assert counts == {Role.STUDENT: 12, Role.FACULTY: 4, Role.FINANCE: 1, Role.PARENT: 2}
    assert User.objects.get(email="admin@north.zeeqwat.test").school.code == "north"
    assert User.objects.get(email="super@zeeqwat.test").is_superuser


def test_seed_demo_is_idempotent(db, settings):
    settings.DEBUG = True
    call_command("seed_demo"); call_command("seed_demo")
    assert User.objects.count() == 26 and School.objects.count() == 3
    counts = (AcademicYear.objects.count(), Term.objects.count(), Section.objects.count(), Student.objects.count(),
              Enrollment.objects.count(), TeachingAssignment.objects.count())
    assert counts == (4, 3, 13, 22, 22, 90)
    assert (Guardian.objects.count(), GuardianLink.objects.count()) == (20, 23)


def test_seed_demo_builds_academic_setup(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo, north = School.objects.get(code="demo"), School.objects.get(code="north")
    current = current_academic_year(demo)
    assert (current.name, current.start_date, current.end_date) == ("2026–2027", date(2026, 6, 1), date(2027, 3, 31))
    assert demo.academic_years.count() == 2
    assert list(Grade.objects.filter(school=demo).values_list("name", flat=True)) == ["KG", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5"]
    assert Section.objects.filter(academic_year=current).count() == 12 and Subject.objects.filter(school=demo).count() == 8
    assert (Student.objects.filter(school=demo).count(), Student.objects.filter(school=demo, user__isnull=False).count()) == (20, 12)
    assert Enrollment.objects.filter(academic_year=current).count() == 20
    assert TeachingAssignment.objects.filter(school=demo).count() == 90
    assert {a.teacher.email for a in TeachingAssignment.objects.all()} == {f"teacher{i}@demo.zeeqwat.test" for i in range(1, 5)}
    assert student_for_user(User.objects.get(email="student1@demo.zeeqwat.test")).full_name == "Aung Myat"
    assert enrolled_student_count(north) == 2


def test_seed_demo_adds_revision_data(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo, e2e = School.objects.get(code="demo"), School.objects.get(code="e2e")
    current = current_academic_year(demo)
    assert [(t.name, t.name_my, t.start_date, t.end_date) for t in terms_for_year(demo)] == [
        ("Term 1", "ပထမ စာသင်ကာလ", date(2026, 6, 1), date(2026, 9, 30)),
        ("Term 2", "ဒုတိယ စာသင်ကာလ", date(2026, 10, 1), date(2026, 12, 31)),
        ("Term 3", "တတိယ စာသင်ကာလ", date(2027, 1, 1), date(2027, 3, 31)),
    ]
    assert Grade.objects.get(school=demo, name="KG").name_my == "သူငယ်တန်း"
    assert Subject.objects.get(school=demo, code="MAT").name_my == "သင်္ချာ"
    assert not Section.objects.filter(academic_year=current, room="").exists()
    assert Enrollment.objects.get(academic_year=current, student__admission_no="DPS-0020").start_date == date(2026, 11, 2)
    assert Enrollment.objects.filter(academic_year=current, start_date=date(2026, 6, 1)).count() == 19
    assert Student.objects.filter(school=demo, admission_date__isnull=False).count() == 10
    assert current_academic_year(e2e).name == "2026–2027" and not Section.objects.filter(school=e2e).exists()
    assert User.objects.get(email="admin@e2e.zeeqwat.test").school == e2e


def test_seed_demo_restores_the_demo_current_year(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo = School.objects.get(code="demo")
    AcademicYear.objects.filter(school=demo).update(is_current=False)
    AcademicYear.objects.create(school=demo, name="E2E 1", start_date=date(2090, 6, 1), end_date=date(2091, 3, 31), is_current=True)
    call_command("seed_demo")
    assert current_academic_year(demo).name == "2026–2027"


def test_seed_demo_refuses_without_debug(db, settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed_demo")


def test_seed_demo_e2e_school_accounts_and_current_year(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    e2e = School.objects.get(code="e2e")
    assert e2e.name == "E2E Test School"
    roles = {u.email: (u.role, u.full_name) for u in User.objects.filter(school=e2e)}
    assert roles == {
        "admin@e2e.zeeqwat.test": (Role.SCHOOL_ADMIN, "E2E Admin"),
        "teacher@e2e.zeeqwat.test": (Role.FACULTY, "E2E Teacher"),
        "student@e2e.zeeqwat.test": (Role.STUDENT, "E2E Student"),
        "parent@e2e.zeeqwat.test": (Role.PARENT, "E2E Parent"),
    }
    assert User.objects.get(email="admin@e2e.zeeqwat.test").check_password(DEMO_PASSWORD)
    # An e2e run leaves its own year current; the next seed makes 2026–2027 current again.
    AcademicYear.objects.filter(school=e2e).update(is_current=False)
    AcademicYear.objects.create(school=e2e, name="E2E 1", start_date=date(2090, 6, 1), end_date=date(2091, 3, 31), is_current=True)
    call_command("seed_demo")
    assert current_academic_year(e2e).name == "2026–2027"


def test_seed_demo_prints_the_summary(db, settings, capsys):
    settings.DEBUG = True; call_command("seed_demo")
    out = capsys.readouterr().out
    assert "Seeded 26 demo accounts in 3 schools." in out
    assert "Academic setup: demo 2 years, 3 terms, 12 sections, 8 subjects, 20 students; north 2 students; e2e 1 year." in out


# Re-seeding after normal edits through the Admin pages (each used to raise IntegrityError
# and roll back the password reset too).

def _scramble_demo_passwords():
    for user in User.objects.filter(email__endswith="@demo.zeeqwat.test"):
        user.set_password("Changed-by-hand-1"); user.save()


def _demo_users_can_sign_in():
    users = User.objects.filter(email__endswith="@demo.zeeqwat.test")
    return users.count() == 20 and all(u.is_active and u.check_password(DEMO_PASSWORD) for u in users)


def test_seed_demo_reclaims_a_student_login_relinked_to_another_record(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo, student1 = School.objects.get(code="demo"), User.objects.get(email="student1@demo.zeeqwat.test")
    Student.objects.filter(school=demo, admission_no="DPS-0001").update(user=None)
    other = Student.objects.create(school=demo, admission_no="HAND-1", full_name="Hand Added", gender="female",
                                   date_of_birth=date(2015, 1, 1), user=student1)
    _scramble_demo_passwords()
    call_command("seed_demo")
    other.refresh_from_db()
    assert other.user is None and student_for_user(student1).admission_no == "DPS-0001"
    assert _demo_users_can_sign_in()


def test_seed_demo_frees_a_reused_roll_number(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo = School.objects.get(code="demo")
    e3 = Enrollment.objects.get(student__admission_no="DPS-0003", academic_year=current_academic_year(demo))
    assert e3.roll_no == 1
    e3.roll_no = 5; e3.save()
    hand = Student.objects.create(school=demo, admission_no="HAND-2", full_name="Hand Added", gender="male",
                                  date_of_birth=date(2015, 1, 1))
    mine = Enrollment.objects.create(school=demo, academic_year=e3.academic_year, section=e3.section, student=hand,
                                     roll_no=1, start_date=e3.start_date)
    _scramble_demo_passwords()
    call_command("seed_demo")
    e3.refresh_from_db(); mine.refresh_from_db()
    assert (e3.roll_no, mine.roll_no, mine.section_id) == (1, None, e3.section_id)
    assert _demo_users_can_sign_in()


def test_seed_demo_frees_a_subject_code_kept_by_a_renamed_subject(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo = School.objects.get(code="demo")
    Subject.objects.filter(school=demo, name="Mathematics").update(name="Maths")
    _scramble_demo_passwords()
    call_command("seed_demo")
    assert Subject.objects.get(school=demo, name="Maths").code == ""
    assert Subject.objects.get(school=demo, name="Mathematics").code == "MAT"
    assert _demo_users_can_sign_in()


def test_seed_demo_keeps_the_password_reset_when_the_academic_seed_fails(db, settings, monkeypatch):
    settings.DEBUG = True; call_command("seed_demo")
    _scramble_demo_passwords()

    def broken(*args, **kwargs):
        raise IntegrityError("boom")

    monkeypatch.setattr("apps.accounts.management.commands.seed_demo.seed_academics", broken)
    with pytest.raises(CommandError):
        call_command("seed_demo")
    assert _demo_users_can_sign_in()


# Guardians (_demo_guardians).

def _demo_student(admission_no):
    return Student.objects.get(school__code="demo", admission_no=admission_no)


def _no_student_has_two_payers():
    return not GuardianLink.objects.filter(pays_fees=True).values("student").annotate(n=Count("id")).filter(n__gt=1).exists()


def test_seed_demo_links_guardians(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo, north, e2e = (School.objects.get(code=c) for c in ("demo", "north", "e2e"))
    counts = {s.code: (Guardian.objects.filter(school=s).count(), GuardianLink.objects.filter(school=s).count())
              for s in (demo, north, e2e)}
    assert counts == {"demo": (19, 22), "north": (1, 1), "e2e": (0, 0)}
    parent1, parent2 = (User.objects.get(email=f"parent{i}@demo.zeeqwat.test") for i in (1, 2))
    assert [s.full_name for s in children_for_parent(parent1)] == ["Aung Myat", "Su Myat Noe"]
    assert [s.full_name for s in children_for_parent(parent2)] == ["Htet Arkar"]
    assert fee_payer(_demo_student("DPS-0020")) is None
    assert fee_payer(_demo_student("DPS-0015")).full_name == "Daw Aye Aye"
    assert sum(fee_payer(s) is not None for s in Student.objects.filter(school=demo)) == 19
    assert _no_student_has_two_payers()
    assert [s.admission_no for s in siblings(_demo_student("DPS-0001"))] == ["DPS-0002"]
    assert [s.admission_no for s in siblings(_demo_student("DPS-0013"))] == ["DPS-0014"]
    teacher1, teacher4 = (User.objects.get(email=f"teacher{i}@demo.zeeqwat.test") for i in (1, 4))
    assert [c.full_name for c in guardian_contacts(_demo_student("DPS-0001"), teacher1)] == ["U Tun Tun"]
    assert guardian_contacts(_demo_student("DPS-0001"), teacher4) == []
    tun = Guardian.objects.get(school=demo, full_name="U Tun Tun")
    assert (tun.phone, tun.email, tun.name_my) == ("09000000001", "tun.tun@demo.zeeqwat.test", "ဦးထွန်းထွန်း")
    assert Guardian.objects.get(school=demo, full_name="U Htay Aung").phone == "09000000019"


def test_seed_demo_reclaims_the_parent_login_and_the_payer(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo, parent1 = School.objects.get(code="demo"), User.objects.get(email="parent1@demo.zeeqwat.test")
    aung = _demo_student("DPS-0001")
    tun = Guardian.objects.get(school=demo, full_name="U Tun Tun")
    tun.user = None; tun.save()
    hand = Guardian.objects.create(school=demo, full_name="Daw Hand Added", phone="09987654321", user=parent1)
    GuardianLink.objects.filter(student=aung, guardian=tun).update(pays_fees=False)
    hand_link = GuardianLink.objects.create(school=demo, student=aung, guardian=hand, relation="guardian", pays_fees=True)
    _scramble_demo_passwords()
    call_command("seed_demo")
    hand.refresh_from_db(); tun.refresh_from_db(); hand_link.refresh_from_db()
    assert hand.user is None
    assert tun.user == parent1
    assert fee_payer(aung) == tun
    assert hand_link.pays_fees is False
    assert _demo_users_can_sign_in()


def test_seed_demo_survives_a_shared_seeded_phone(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo = School.objects.get(code="demo")
    tun = Guardian.objects.get(school=demo, full_name="U Tun Tun")
    khin = Guardian.objects.get(school=demo, full_name="Daw Khin Myat")
    wah = Guardian.objects.get(school=demo, full_name="Daw Wah Wah")
    hand = Guardian.objects.create(school=demo, full_name="U Same Phone", phone="09000000001")
    wah.phone = "09000000002"; wah.save()
    call_command("seed_demo")
    tun.refresh_from_db(); hand.refresh_from_db(); wah.refresh_from_db()
    assert tun.user.email == "parent1@demo.zeeqwat.test" and tun.links.count() == 2
    assert hand.user is None and not hand.links.exists()
    assert [s.full_name for s in children_for_parent(tun.user)] == ["Aung Myat", "Su Myat Noe"]
    # Daw Khin Myat is older than the edited Daw Wah Wah, so she is the row matched for 09000000002.
    khin.refresh_from_db()
    assert list(khin.links.values_list("student__admission_no", flat=True).order_by("student__admission_no")) == ["DPS-0001", "DPS-0002"]
    assert (wah.full_name, wah.phone) == ("Daw Wah Wah", "09000000002")
    assert list(wah.links.values_list("student__admission_no", flat=True)) == ["DPS-0020"]
    fresh = Guardian.objects.get(school=demo, phone="09000000006")
    assert fresh.pk != wah.pk and fresh.full_name == "Daw Wah Wah"
    assert list(fresh.links.values_list("student__admission_no", flat=True)) == ["DPS-0020"]
    assert (Guardian.objects.filter(school=demo).count(), GuardianLink.objects.filter(school=demo).count()) == (21, 23)
    assert _no_student_has_two_payers()
