import pytest
from rest_framework.test import APIClient

from apps.accounts.models import LoginEvent, Role, User
from apps.audit.models import AuditLog


def test_list_only_own_school_paginated(admin_client, make_user, other_school):
    make_user(email="t@demo.test"); make_user(email="x@other.test", school=other_school)
    r = admin_client.get("/api/admin/users/")
    assert r.data["count"] == 2 and {u["email"] for u in r.data["results"]} == {"admin@demo.test", "t@demo.test"}


def test_list_search_role_and_status_filters(admin_client, make_user):
    make_user(email="aye@demo.test", full_name="Aye Aye", role=Role.STUDENT)
    make_user(email="pending@demo.test", password=None)
    make_user(email="off@demo.test", is_active=False)
    emails = lambda q: {u["email"] for u in admin_client.get(f"/api/admin/users/?{q}").data["results"]}
    assert emails("search=aye") == {"aye@demo.test"}
    assert emails("role=student") == {"aye@demo.test"}
    assert emails("status=pending") == {"pending@demo.test"}
    assert emails("status=inactive") == {"off@demo.test"}


def test_create_returns_activation_link(admin_client):
    r = admin_client.post("/api/admin/users/", {"email": "new@demo.test", "full_name": "New", "role": "faculty"}, format="json")
    assert r.status_code == 201 and r.data["status"] == "pending" and r.data["activation_link"]["url"]


def test_create_validation_errors(admin_client, make_user):
    make_user(email="t@demo.test")
    assert admin_client.post("/api/admin/users/", {"email": "T@demo.test", "full_name": "T", "role": "faculty"}, format="json").data == {"detail": "A user with this email already exists."}
    assert "role" in admin_client.post("/api/admin/users/", {"email": "s@demo.test", "full_name": "S", "role": "super_admin"}, format="json").data


def test_patch_and_own_role_rule(admin_client, school_admin, make_user):
    u = make_user(email="t@demo.test")
    assert admin_client.patch(f"/api/admin/users/{u.id}/", {"phone": "09-123"}, format="json").data["phone"] == "09-123"
    r = admin_client.patch(f"/api/admin/users/{school_admin.id}/", {"role": "faculty"}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "You can't change your own role."}


def test_account_actions(admin_client, school_admin, make_user):
    u = make_user(email="t@demo.test")
    assert admin_client.post(f"/api/admin/users/{u.id}/deactivate/").data["status"] == "inactive"
    assert admin_client.post(f"/api/admin/users/{u.id}/activate/").data["user"]["status"] == "active"
    assert admin_client.post(f"/api/admin/users/{u.id}/reset-password/").data["activation_link"]["url"]
    assert admin_client.post(f"/api/admin/users/{school_admin.id}/deactivate/").status_code == 400
    r = admin_client.post(f"/api/admin/users/{school_admin.id}/reset-password/")
    assert r.status_code == 400 and r.data == {"detail": "You can't reset your own password here."}


def test_login_history_newest_first(admin_client, make_user):
    u = make_user(email="t@demo.test")
    LoginEvent.objects.create(user=u, school=u.school, email=u.email, success=False)
    LoginEvent.objects.create(user=u, school=u.school, email=u.email, success=True)
    assert [e["success"] for e in admin_client.get(f"/api/admin/users/{u.id}/login-history/").data["results"]] == [True, False]


@pytest.mark.parametrize("method,suffix", [("get", ""), ("patch", ""), ("post", "activate/"), ("post", "deactivate/"), ("post", "reset-password/"), ("get", "login-history/")])
def test_other_school_user_is_404_on_every_route(admin_client, make_user, other_school, method, suffix):
    victim = make_user(email="x@other.test", school=other_school)
    r = getattr(admin_client, method)(f"/api/admin/users/{victim.id}/{suffix}", {"full_name": "Hacked"}, format="json")
    assert r.status_code == 404
    victim.refresh_from_db()
    assert victim.full_name == "Test User" and victim.status == "active"
    assert not AuditLog.objects.exists()


def test_non_admin_forbidden(make_user):
    c = APIClient(); c.force_login(make_user(email="t@demo.test"))
    assert c.get("/api/admin/users/").status_code == 403


def test_deactivated_user_session_stops_working(admin_client, make_user):
    u = make_user(email="t@demo.test")
    c = APIClient(); c.force_login(u)
    assert c.get("/api/auth/me/").status_code == 200
    admin_client.post(f"/api/admin/users/{u.id}/deactivate/")
    assert c.get("/api/auth/me/").status_code == 401


# --- Extra checks: auth, writes that must not leak, ordering, shapes ----------


def test_signed_out_is_401_on_list_and_detail_routes(make_user):
    u = make_user(email="t@demo.test")
    c = APIClient()
    assert c.get("/api/admin/users/").status_code == 401
    assert c.post(f"/api/admin/users/{u.id}/deactivate/").status_code == 401
    assert c.get(f"/api/admin/users/{u.id}/login-history/").status_code == 401


@pytest.mark.parametrize("role", [Role.FACULTY, Role.FINANCE, Role.STUDENT, Role.PARENT])
def test_non_admin_forbidden_on_actions(make_user, role):
    target = make_user(email="target@demo.test")
    c = APIClient(); c.force_login(make_user(email=f"{role}@demo.test", role=role))
    assert c.post(f"/api/admin/users/{target.id}/deactivate/").status_code == 403
    target.refresh_from_db()
    assert target.is_active


def test_put_and_delete_are_not_allowed(admin_client, make_user):
    u = make_user(email="t@demo.test")
    assert admin_client.put(f"/api/admin/users/{u.id}/", {"full_name": "X"}, format="json").status_code == 405
    assert admin_client.delete(f"/api/admin/users/{u.id}/").status_code == 405
    assert User.objects.filter(pk=u.pk).exists()


def test_create_ignores_school_and_status_in_body(admin_client, school, other_school):
    r = admin_client.post(
        "/api/admin/users/",
        {"email": "n@demo.test", "full_name": "N", "role": "faculty", "school": other_school.id, "is_active": False},
        format="json",
    )
    assert r.status_code == 201
    user = User.objects.get(email="n@demo.test")
    assert user.school == school and user.is_active and "school" not in r.data


def test_patch_ignores_non_editable_fields(admin_client, school, other_school, make_user):
    u = make_user(email="t@demo.test")
    r = admin_client.patch(
        f"/api/admin/users/{u.id}/",
        {"school": other_school.id, "is_active": False, "status": "inactive", "is_staff": True},
        format="json",
    )
    assert r.status_code == 200
    u.refresh_from_db()
    assert (u.school, u.is_active, u.is_staff) == (school, True, False)
    assert not AuditLog.objects.exists()


def test_create_writes_audit_with_client_ip_and_normalized_email(admin_client, school_admin):
    r = admin_client.post(
        "/api/admin/users/", {"email": "  New@Demo.TEST ", "full_name": "New", "role": "student"}, format="json"
    )
    assert r.data["email"] == "new@demo.test"
    log = AuditLog.objects.get(action="user.created")
    assert log.actor == school_admin and log.ip_address == "127.0.0.1"


def test_create_response_shape(admin_client):
    r = admin_client.post(
        "/api/admin/users/",
        {"email": "n@demo.test", "full_name": "N", "role": "parent", "phone": "09-1", "preferred_language": "my"},
        format="json",
    )
    assert set(r.data) == {
        "id", "email", "full_name", "phone", "role", "preferred_language", "status", "last_login",
        "date_joined", "activation_link",
    }
    assert set(r.data["activation_link"]) == {"url", "expires_at"}
    assert (r.data["phone"], r.data["preferred_language"]) == ("09-1", "my")


def test_list_is_ordered_by_full_name_then_id(admin_client, make_user):
    b1 = make_user(email="b1@demo.test", full_name="Bo")
    make_user(email="a@demo.test", full_name="Aung")
    b2 = make_user(email="b2@demo.test", full_name="Bo")
    names = [(u["full_name"], u["id"]) for u in admin_client.get("/api/admin/users/").data["results"]]
    assert names == [("Aung", names[0][1]), ("Bo", b1.id), ("Bo", b2.id), ("Demo Admin", names[3][1])]


def test_list_is_paginated_by_20(admin_client, make_user):
    for i in range(21):
        make_user(email=f"u{i:02}@demo.test")
    r = admin_client.get("/api/admin/users/")
    assert r.data["count"] == 22 and len(r.data["results"]) == 20 and r.data["next"]
    assert len(admin_client.get("/api/admin/users/?page=2").data["results"]) == 2


def test_status_active_filter_excludes_pending_and_inactive(admin_client, make_user):
    make_user(email="pending@demo.test", password=None)
    make_user(email="off@demo.test", is_active=False)
    emails = {u["email"] for u in admin_client.get("/api/admin/users/?status=active").data["results"]}
    assert emails == {"admin@demo.test"}


def test_search_matches_email_and_phone(admin_client, make_user, school_admin):
    u = make_user(email="kyaw@demo.test")
    u.phone = "09-777"; u.save()
    emails = lambda q: {x["email"] for x in admin_client.get(f"/api/admin/users/?{q}").data["results"]}
    assert emails("search=KYAW@") == {"kyaw@demo.test"}
    assert emails("search=777") == {"kyaw@demo.test"}


def test_invalid_filter_values_are_400(admin_client):
    assert "status" in admin_client.get("/api/admin/users/?status=deleted").data
    assert admin_client.get("/api/admin/users/?role=super_admin").status_code == 400


def test_activate_already_active_is_400_with_exact_message(admin_client, make_user):
    u = make_user(email="t@demo.test")
    r = admin_client.post(f"/api/admin/users/{u.id}/activate/")
    assert r.status_code == 400 and r.data == {"detail": "This user is already active."}


def test_activate_pending_user_returns_link_and_active_user_returns_null(admin_client, make_user):
    pending = make_user(email="p@demo.test", password=None, is_active=False)
    used = make_user(email="u@demo.test", is_active=False)
    r = admin_client.post(f"/api/admin/users/{pending.id}/activate/")
    assert r.data["user"]["status"] == "pending" and r.data["activation_link"]["url"]
    r = admin_client.post(f"/api/admin/users/{used.id}/activate/")
    assert r.data == {"user": r.data["user"], "activation_link": None}


def test_retrieve_shape_has_no_sensitive_fields(admin_client, make_user):
    u = make_user(email="t@demo.test")
    data = admin_client.get(f"/api/admin/users/{u.id}/").data
    assert set(data) == {
        "id", "email", "full_name", "phone", "role", "preferred_language", "status", "last_login", "date_joined",
    }


def test_login_history_only_shows_that_user(admin_client, make_user):
    u = make_user(email="t@demo.test")
    other = make_user(email="o@demo.test")
    LoginEvent.objects.create(user=other, school=other.school, email=other.email, success=True)
    LoginEvent.objects.create(user=u, school=u.school, email=u.email, success=True, ip_address="10.0.0.1", user_agent="UA")
    r = admin_client.get(f"/api/admin/users/{u.id}/login-history/")
    assert r.data["count"] == 1
    assert set(r.data["results"][0]) == {"id", "success", "ip_address", "user_agent", "created_at"}
    assert r.data["results"][0]["ip_address"] == "10.0.0.1"
