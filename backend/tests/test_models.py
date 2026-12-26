import pytest
from django.db import IntegrityError

from apps.accounts.models import Role, User


def test_database_is_postgresql(db):
    from django.db import connection
    assert connection.vendor == "postgresql"


def test_create_user_normalizes_email(school):
    u = User.objects.create_user("  Teacher@Demo.TEST ", "T", role=Role.FACULTY, school=school)
    assert u.email == "teacher@demo.test"


def test_new_user_without_password_has_unusable_password(school):
    u = User.objects.create_user("p@demo.test", "P", role=Role.STUDENT, school=school)
    assert not u.has_usable_password()


def test_email_unique_regardless_of_case(make_user):
    make_user(email="teacher@demo.test")
    with pytest.raises(IntegrityError):
        make_user(email="TEACHER@demo.test")


def test_school_role_requires_school(db):
    with pytest.raises(IntegrityError):
        User.objects.create_user("x@demo.test", "X", role=Role.FACULTY, school=None)


def test_super_admin_must_not_have_school(school):
    with pytest.raises(IntegrityError):
        User.objects.create_user("s@zeeqwat.test", "S", role=Role.SUPER_ADMIN, school=school)


def test_create_superuser_is_super_admin(db):
    u = User.objects.create_superuser("super@zeeqwat.test", "Super", "Str0ng-pass-123")
    assert (u.role, u.school, u.is_staff, u.is_superuser, u.is_active) == (Role.SUPER_ADMIN, None, True, True, True)


def test_django_admin_user_add_page_loads(client, db):
    su = User.objects.create_superuser("super@zeeqwat.test", "Super", "Str0ng-pass-123")
    client.force_login(su)
    assert client.get("/django-admin/accounts/user/add/").status_code == 200
    assert client.get("/django-admin/schools/school/add/").status_code == 200


def test_api_schema_available(admin_client):
    assert admin_client.get("/api/schema/").status_code == 200


def test_api_schema_generates_without_warnings(db, tmp_path):
    # Catches an auth class (e.g. SessionAuthentication401) with no OpenAPI extension.
    from django.core.management import call_command
    call_command("spectacular", "--fail-on-warn", "--file", str(tmp_path / "schema.yml"))
