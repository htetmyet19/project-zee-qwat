import math
from collections import Counter
from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from guardian_factories import link_guardian, make_guardian

from apps.academics.models import Section
from apps.academics.selectors import current_academic_year
from apps.accounts.models import LoginEvent, Role, User
from apps.audit.models import AuditLog
from apps.schools.models import School
from apps.students.models import Enrollment, Guardian, GuardianLink, Student
from apps.students.selectors import enrolled_student_count

ROLES = [Role.SCHOOL_ADMIN, Role.FINANCE, Role.FACULTY, Role.STUDENT, Role.PARENT]


@pytest.fixture
def seeded(db, settings):
    settings.DEBUG = True
    call_command("seed_demo", stdout=StringIO())
    return School.objects.get(code="demo")


def _bulk(*args):
    out = StringIO()
    call_command("seed_bulk", *args, stdout=out)
    return out.getvalue()


def _bulk_counts():
    return (
        User.objects.filter(email__startswith="bulk-").count(),
        Student.objects.filter(admission_no__startswith="BULK-").count(),
        Enrollment.objects.filter(student__admission_no__startswith="BULK-").count(),
    )


def test_seed_bulk_creates_fifty_accounts_per_role(seeded):
    _bulk()
    assert User.objects.filter(email__startswith="bulk-").count() == 250
    for role in ROLES:
        assert User.objects.filter(school=seeded, role=role, email__startswith="bulk-").count() == 50
    teacher = User.objects.get(email="bulk-teacher-001@demo.zeeqwat.test")
    assert teacher.role == Role.FACULTY and teacher.school == seeded
    assert teacher.check_password("Demo-pass-2026") and teacher.is_active and teacher.status == "active"
    assert User.objects.filter(email="bulk-parent-050@demo.zeeqwat.test", role=Role.PARENT).exists()
    assert not User.objects.filter(email__startswith="bulk-finance-", finance_member__isnull=False).exists()


def test_seed_bulk_enrols_fifty_linked_students(seeded):
    _bulk()
    students = Student.objects.filter(admission_no__startswith="BULK-").select_related("user")
    assert students.count() == 50
    assert all(s.user.email.startswith("bulk-student-") and s.full_name == s.user.full_name for s in students)
    assert all(s.name_my and s.school == seeded for s in students)
    assert len({s.gender for s in students}) > 1 and len({s.date_of_birth for s in students}) > 1
    assert Student.objects.get(admission_no="BULK-0001").user.email == "bulk-student-001@demo.zeeqwat.test"
    year = current_academic_year(seeded)
    enrolments = Enrollment.objects.filter(academic_year=year, student__admission_no__startswith="BULK-")
    assert enrolments.count() == 50
    assert all(e.roll_no is None and e.end_date is None and e.start_date == year.start_date for e in enrolments)
    sections = Section.objects.filter(academic_year=year).count()
    per_section = Counter(e.section_id for e in enrolments)
    assert len(per_section) == sections and max(per_section.values()) <= math.ceil(50 / sections)


def test_seed_bulk_twice_keeps_the_same_counts(seeded):
    _bulk()
    first = Student.objects.get(admission_no="BULK-0007")
    _bulk()
    assert _bulk_counts() == (250, 50, 50)
    again = Student.objects.get(admission_no="BULK-0007")
    assert (again.pk, again.full_name, again.date_of_birth, again.gender) == (
        first.pk, first.full_name, first.date_of_birth, first.gender
    )


def test_seed_bulk_leaves_demo_data_alone(seeded):
    _bulk()
    assert User.objects.exclude(email__startswith="bulk-").count() == 26
    assert Student.objects.exclude(admission_no__startswith="BULK-").count() == 22
    assert enrolled_student_count(seeded) == 20 + 50


def test_seed_bulk_without_seed_demo_fails_cleanly(db, settings):
    settings.DEBUG = True
    with pytest.raises(CommandError, match=r"^Run `python manage\.py seed_demo` first\.$"):
        _bulk()
    assert User.objects.count() == 0 and Student.objects.count() == 0
    School.objects.create(code="demo", name="Demo Private School")  # a school with no current year
    with pytest.raises(CommandError, match=r"^Run `python manage\.py seed_demo` first\.$"):
        _bulk()
    assert User.objects.count() == 0


def test_seed_bulk_refuses_without_debug(seeded, settings):
    settings.DEBUG = False
    with pytest.raises(CommandError, match="DEBUG=True"):
        _bulk()
    assert User.objects.filter(email__startswith="bulk-").count() == 0


def test_seed_bulk_remove_deletes_only_bulk_data(seeded):
    _bulk()
    out = _bulk("--remove")
    assert _bulk_counts() == (0, 0, 0)
    assert User.objects.count() == 26 and Student.objects.filter(school=seeded).count() == 20
    assert enrolled_student_count(seeded) == 20
    assert "Removed 250 bulk accounts and 50 bulk students; deactivated 0 that are still referenced." in out


def test_seed_bulk_remove_after_a_bulk_login(seeded, api_client):
    _bulk()
    r = api_client.post(
        "/api/auth/login/",
        {"email": "bulk-admin-001@demo.zeeqwat.test", "password": "Demo-pass-2026"},
        format="json",
    )
    assert r.status_code == 200
    admin = User.objects.get(email="bulk-admin-001@demo.zeeqwat.test")
    assert LoginEvent.objects.filter(user=admin, success=True).exists()
    # Signing in writes no audit row, so add one as an action by this admin would.
    audit = AuditLog.objects.create(
        school=seeded, actor=admin, action="user.updated", target_type="user", target_id="1"
    )
    out = _bulk("--remove")
    # LoginEvent.user cascades and AuditLog.actor is SET_NULL, so neither blocks the delete.
    assert "Removed 250 bulk accounts and 50 bulk students; deactivated 0 that are still referenced." in out
    assert not User.objects.filter(pk=admin.pk).exists()
    audit.refresh_from_db()
    assert audit.actor is None


def test_seed_bulk_remove_deactivates_a_protected_account(seeded):
    _bulk()
    teacher = User.objects.get(email="bulk-teacher-001@demo.zeeqwat.test")
    section = Section.objects.filter(academic_year=current_academic_year(seeded)).first()
    section.class_teacher = teacher
    section.save()
    out = _bulk("--remove")
    assert "Removed 249 bulk accounts and 50 bulk students; deactivated 1 that are still referenced." in out
    teacher.refresh_from_db()
    assert not teacher.is_active
    assert User.objects.filter(email__startswith="bulk-").count() == 1
    assert User.objects.exclude(email__startswith="bulk-").count() == 26


def test_seed_bulk_prints_summary(seeded):
    out = _bulk()
    assert (
        "Bulk demo data: 250 accounts (50 per role) and 50 enrolled students in Demo Private School." in out
    )


def test_seed_bulk_remove_drops_guardian_links_of_bulk_students(seeded):
    _bulk()
    student = Student.objects.get(admission_no="BULK-0001")
    guardian = make_guardian(seeded, "Daw Bulk Guardian", "09000000777")
    link = link_guardian(student, guardian)
    _bulk("--remove")
    assert not Student.objects.filter(pk=student.pk).exists()
    assert not GuardianLink.objects.filter(pk=link.pk).exists()
    assert Guardian.objects.filter(pk=guardian.pk).exists()
