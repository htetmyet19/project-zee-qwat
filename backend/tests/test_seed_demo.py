from datetime import date

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.academics.models import AcademicYear, Grade, Section, Subject, TeachingAssignment, Term
from apps.academics.selectors import current_academic_year, terms_for_year
from apps.accounts.management.commands.seed_demo import DEMO_PASSWORD
from apps.accounts.models import Role, User
from apps.schools.models import School
from apps.students.models import Enrollment, Student
from apps.students.selectors import enrolled_student_count, student_for_user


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
    assert User.objects.count() == 25 and School.objects.count() == 3
    counts = (AcademicYear.objects.count(), Term.objects.count(), Section.objects.count(), Student.objects.count(),
              Enrollment.objects.count(), TeachingAssignment.objects.count())
    assert counts == (4, 3, 13, 22, 22, 90)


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
    assert "Seeded 25 demo accounts in 3 schools." in out
    assert "Academic setup: demo 2 years, 3 terms, 12 sections, 8 subjects, 20 students; north 2 students; e2e 1 year." in out
