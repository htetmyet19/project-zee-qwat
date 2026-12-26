from datetime import timedelta

import pytest
from django.utils import timezone
from django.utils.http import urlsafe_base64_encode
from freezegun import freeze_time
from helpers import link_parts
from rest_framework.test import APIClient

from apps.accounts.services import (
    InvalidActivationLink,
    activate_account,
    issue_activation_link,
    update_school_user,
)
from apps.audit.models import AuditLog


def test_issue_activation_link_builds_url_and_sends_email(make_user, settings, mailoutbox):
    user = make_user(email="new@demo.test", password=None)
    link = issue_activation_link(user)
    assert link.url.startswith(f"{settings.FRONTEND_URL}/activate?uid=") and "&token=" in link.url
    assert len(mailoutbox) == 1 and link.url in mailoutbox[0].body and mailoutbox[0].to == ["new@demo.test"]


def test_status_reflects_password_and_active(make_user):
    assert make_user(email="a@demo.test", password=None).status == "pending"
    assert make_user(email="b@demo.test").status == "active"
    assert make_user(email="c@demo.test", is_active=False).status == "inactive"


def test_activate_account_sets_password(make_user):
    user = make_user(email="new@demo.test", password=None)
    uid, token = link_parts(issue_activation_link(user))
    activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")
    user.refresh_from_db()
    assert user.check_password("Brand-new-pass-77") and user.status == "active"
    assert AuditLog.objects.filter(action="user.account_set_up", actor=user).exists()


def test_activation_link_works_only_once(make_user):
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token=token, password="Other-new-pass-88")


def test_activation_link_rejected_for_deactivated_user(make_user):
    user = make_user(email="new@demo.test", password=None)
    uid, token = link_parts(issue_activation_link(user))
    user.is_active = False; user.save()
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")


def test_activation_link_expires_after_72_hours(make_user):
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    with freeze_time(timezone.now() + timedelta(hours=73)):
        with pytest.raises(InvalidActivationLink):
            activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")


def test_activate_endpoint(api_client, make_user):
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    assert api_client.post("/api/auth/activate/", {"uid": uid, "token": token, "password": "123"}, format="json").data.keys() == {"password", "password_codes"}
    assert api_client.post("/api/auth/activate/", {"uid": uid, "token": "bad", "password": "Brand-new-pass-77"}, format="json").data == {"detail": "This link is invalid or has expired."}
    assert api_client.post("/api/auth/activate/", {"uid": uid, "token": token, "password": "Brand-new-pass-77"}, format="json").status_code == 200
    assert api_client.post("/api/auth/login/", {"email": "new@demo.test", "password": "Brand-new-pass-77"}, format="json").status_code == 200


def test_activate_requires_csrf_token(make_user):
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    c = APIClient(enforce_csrf_checks=True)
    assert c.post("/api/auth/activate/", {"uid": uid, "token": token, "password": "Brand-new-pass-77"}, format="json").status_code == 403


@pytest.mark.parametrize("uid", ["!!", "YWJj", "__8"])  # not base64, non-numeric pk, non-UTF-8 bytes
def test_activate_rejects_malformed_uid(api_client, db, uid):
    r = api_client.post("/api/auth/activate/", {"uid": uid, "token": "x-y", "password": "Brand-new-pass-77"}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "This link is invalid or has expired."}


def test_activate_unknown_user_id_looks_like_bad_token(api_client, make_user):
    uid = urlsafe_base64_encode(b"999999")  # decodes to a numeric pk that doesn't exist
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token="x-y", password="Brand-new-pass-77")
    r = api_client.post("/api/auth/activate/", {"uid": uid, "token": "x-y", "password": "Brand-new-pass-77"}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "This link is invalid or has expired."}


def test_account_set_up_audit_has_no_password_data(make_user):
    user = make_user(email="new@demo.test", password=None)
    uid, token = link_parts(issue_activation_link(user))
    activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")
    log = AuditLog.objects.get(action="user.account_set_up")
    assert log.changes == {} and "Brand-new-pass-77" not in str(log.changes)


def test_weak_password_returns_messages_and_codes(api_client, make_user):
    # The frontend translates known codes; `password` keeps Django's English
    # messages as the fallback (and the existing contract).
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    r = api_client.post("/api/auth/activate/", {"uid": uid, "token": token, "password": "123"}, format="json")
    assert r.status_code == 400
    assert r.data["password_codes"] == ["password_too_short", "password_too_common", "password_entirely_numeric"]
    assert len(r.data["password"]) == 3 and "too short" in r.data["password"][0]
    r = api_client.post("/api/auth/activate/", {"uid": uid, "token": token, "password": "new@demo.test"}, format="json")
    assert r.data["password_codes"] == ["password_too_similar"]


def test_changing_pending_users_email_cancels_their_link(school_admin, make_user):
    user = make_user(email="new@demo.test", password=None)
    uid, token = link_parts(issue_activation_link(user))
    update_school_user(actor=school_admin, user=user, changes={"email": "changed@demo.test"})
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")
