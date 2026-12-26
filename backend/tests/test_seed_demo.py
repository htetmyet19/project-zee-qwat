import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.management.commands.seed_demo import DEMO_PASSWORD
from apps.accounts.models import Role, User
from apps.schools.models import School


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
    assert User.objects.count() == 22 and School.objects.count() == 2


def test_seed_demo_refuses_without_debug(db, settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed_demo")
