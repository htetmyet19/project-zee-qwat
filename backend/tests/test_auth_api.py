from datetime import timedelta

import pytest
from django.contrib.auth import authenticate
from django.utils import timezone
from rest_framework.test import APIClient, APIRequestFactory, force_authenticate
from rest_framework.views import APIView

from apps.accounts.models import LoginEvent, Role
from apps.accounts.permissions import IsSchoolAdmin


def test_csrf_endpoint_sets_cookie(api_client):
    r = api_client.get("/api/auth/csrf/")
    assert r.status_code == 200 and "csrftoken" in r.cookies


def test_login_requires_csrf_token(make_user):
    make_user(email="faculty@demo.test")
    c = APIClient(enforce_csrf_checks=True)
    assert c.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json").status_code == 403


def test_login_success_returns_me_and_records_event(api_client, make_user, school):
    make_user(email="faculty@demo.test")
    r = api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json")
    assert r.status_code == 200
    assert r.data["role"] == "faculty" and r.data["school"] == {"id": school.id, "name": "Demo School", "name_my": ""}
    assert "sessionid" in r.cookies
    assert LoginEvent.objects.get().success is True


def test_login_email_is_case_insensitive(api_client, make_user):
    make_user(email="faculty@demo.test")
    assert api_client.post("/api/auth/login/", {"email": "  Faculty@Demo.TEST ", "password": "Str0ng-pass-123"}, format="json").status_code == 200


@pytest.mark.parametrize("email,password,active", [
    ("faculty@demo.test", "wrong-pass", True),        # wrong password
    ("nobody@demo.test", "Str0ng-pass-123", True),    # unknown email
    ("faculty@demo.test", "Str0ng-pass-123", False),  # deactivated
])
def test_login_failure_same_message(api_client, make_user, email, password, active):
    make_user(email="faculty@demo.test", is_active=active)
    r = api_client.post("/api/auth/login/", {"email": email, "password": password}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "Invalid email or password."}
    assert LoginEvent.objects.filter(success=False).count() == 1


def test_login_locked_after_five_failures(api_client, make_user):
    make_user(email="faculty@demo.test")
    for _ in range(5):
        api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "bad"}, format="json")
    r = api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json")
    assert r.status_code == 429


def test_lockout_is_per_ip(make_user, settings):
    settings.TRUST_X_FORWARDED_FOR = False
    make_user(email="faculty@demo.test")
    a, b = APIClient(REMOTE_ADDR="10.0.0.1"), APIClient(REMOTE_ADDR="10.0.0.2")
    for _ in range(5):
        a.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "bad"}, format="json")
    assert b.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json").status_code == 200


def test_lockout_expires_after_15_minutes(api_client, make_user):
    make_user(email="faculty@demo.test")
    for _ in range(5):
        api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "bad"}, format="json")
    LoginEvent.objects.update(created_at=timezone.now() - timedelta(minutes=16))
    assert api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json").status_code == 200


def test_successful_login_resets_failure_count(api_client, make_user):
    make_user(email="faculty@demo.test")
    good = {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}
    bad = {"email": "faculty@demo.test", "password": "bad"}
    for _ in range(4):
        api_client.post("/api/auth/login/", bad, format="json")
    assert api_client.post("/api/auth/login/", good, format="json").status_code == 200
    api_client.post("/api/auth/logout/")
    api_client.post("/api/auth/login/", bad, format="json")
    assert api_client.post("/api/auth/login/", good, format="json").status_code == 200


def test_me_requires_login(api_client, db):
    r = api_client.get("/api/auth/me/")
    assert r.status_code == 401  # 401 = signed out; 403 is reserved for "not allowed"
    assert r["WWW-Authenticate"] == "Session"


def test_logout_ends_session(admin_client):
    assert admin_client.post("/api/auth/logout/").status_code == 204
    assert admin_client.get("/api/auth/me/").status_code == 401


# --- additions beyond the brief's test list ---


def test_locked_attempt_returns_message_and_is_not_recorded(api_client, make_user):
    make_user(email="faculty@demo.test")
    for _ in range(5):
        api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "bad"}, format="json")
    r = api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json")
    assert r.data == {"detail": "Too many failed attempts. Try again in 15 minutes."}
    assert LoginEvent.objects.count() == 5
    assert "sessionid" not in r.cookies


def test_failed_login_records_user_school_ip_and_agent(make_user, school, settings):
    settings.TRUST_X_FORWARDED_FOR = False
    user = make_user(email="faculty@demo.test")
    c = APIClient(REMOTE_ADDR="10.0.0.9", HTTP_USER_AGENT="pytest-agent")
    c.post("/api/auth/login/", {"email": "Faculty@demo.test", "password": "bad"}, format="json")
    event = LoginEvent.objects.get()
    assert (event.user, event.school, event.email, event.success) == (user, school, "faculty@demo.test", False)
    assert (event.ip_address, event.user_agent) == ("10.0.0.9", "pytest-agent")


def test_me_returns_signed_in_user(admin_client, school_admin, school):
    r = admin_client.get("/api/auth/me/")
    assert r.status_code == 200
    assert r.data == {
        "id": school_admin.id,
        "email": "admin@demo.test",
        "full_name": "Demo Admin",
        "role": "school_admin",
        "preferred_language": "en",
        "school": {"id": school.id, "name": "Demo School", "name_my": ""},
    }


def test_logout_requires_csrf_token_when_signed_in(school_admin):
    c = APIClient(enforce_csrf_checks=True)
    c.force_login(school_admin)
    assert c.post("/api/auth/logout/").status_code == 403
    assert c.get("/api/auth/me/").status_code == 200


def test_authenticate_normalizes_email(make_user):
    user = make_user(email="faculty@demo.test")
    assert authenticate(email="  Faculty@Demo.TEST ", password="Str0ng-pass-123") == user


def test_login_succeeds_with_csrf_token_from_csrf_endpoint(make_user):
    make_user(email="faculty@demo.test")
    c = APIClient(enforce_csrf_checks=True)
    token = c.get("/api/auth/csrf/").cookies["csrftoken"].value
    r = c.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json", HTTP_X_CSRFTOKEN=token)
    assert r.status_code == 200


def test_deactivated_user_session_gets_401(admin_client, school_admin):
    school_admin.is_active = False
    school_admin.save()
    assert admin_client.get("/api/auth/me/").status_code == 401


def test_signed_in_wrong_role_is_still_403(make_user):
    class _AdminOnly(APIView):
        permission_classes = [IsSchoolAdmin]

    request = APIRequestFactory().get("/admin-only/")
    force_authenticate(request, user=make_user(email="faculty@demo.test", role=Role.FACULTY))
    assert _AdminOnly.as_view()(request).status_code == 403
