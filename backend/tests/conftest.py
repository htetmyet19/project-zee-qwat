import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.schools.models import School


@pytest.fixture
def school(db):
    return School.objects.create(name="Demo School", code="demo")


@pytest.fixture
def other_school(db):
    return School.objects.create(name="Other School", code="other")


@pytest.fixture
def make_user(school):
    default_school = school

    def _make(
        email,
        role=Role.FACULTY,
        school=default_school,
        password="Str0ng-pass-123",
        is_active=True,
        full_name="Test User",
    ):
        return User.objects.create_user(
            email,
            full_name,
            password=password,
            role=role,
            school=school,
            is_active=is_active,
        )

    return _make


@pytest.fixture
def school_admin(make_user):
    return make_user("admin@demo.test", role=Role.SCHOOL_ADMIN, full_name="Demo Admin")


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def admin_client(school_admin):
    client = APIClient()
    client.force_login(school_admin)
    return client
