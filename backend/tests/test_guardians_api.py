import pytest
from academic_factories import enrol, make_grade, make_section, make_student, make_year
from guardian_factories import link_guardian, make_guardian
from rest_framework.test import APIClient

from apps.accounts.models import Role
from apps.audit.models import AuditLog
from apps.students import services
from apps.students.api import GuardianViewSet
from apps.students.models import Guardian
from apps.students.phone import PHONE_INVALID
from apps.students.services import GUARDIAN_ACCOUNT_TAKEN

GUARDIANS = "/api/admin/guardians/"
LINKS = "/api/admin/guardian-links/"

ENDPOINTS = [
    ("get", GUARDIANS), ("post", GUARDIANS), ("get", f"{GUARDIANS}1/"), ("patch", f"{GUARDIANS}1/"),
    ("delete", f"{GUARDIANS}1/"), ("post", f"{GUARDIANS}1/link-account/"), ("post", f"{GUARDIANS}1/unlink-account/"),
    ("get", f"{GUARDIANS}account-options/"), ("get", LINKS), ("post", LINKS), ("patch", f"{LINKS}1/"), ("delete", f"{LINKS}1/"),
]


@pytest.mark.parametrize("method,url", ENDPOINTS)
def test_signed_out_is_401_and_other_roles_403(api_client, make_user, method, url):
    assert getattr(api_client, method)(url, {}, format="json").status_code == 401
    for role in (Role.FINANCE, Role.FACULTY, Role.PARENT):
        c = APIClient(); c.force_login(make_user(f"{role}@demo.test", role=role))
        assert getattr(c, method)(url, {}, format="json").status_code == 403


def test_guardian_row_shape(admin_client, school, make_user):
    p = make_user("p@demo.test", role=Role.PARENT, full_name="Daw Mya Mya")
    g = make_guardian(school, name_my="ဒေါ်မြမြ", user=p)
    su, aung = make_student(school, "DPS-0002", "Su Myat Noe"), make_student(school, "DPS-0001", "Aung Myat")
    link_guardian(su, g, pays_fees=True, teachers_may_contact=True); link_guardian(aung, g)
    r = admin_client.get(f"{GUARDIANS}{g.id}/")
    assert r.data == {
        "id": g.id, "full_name": "Daw Mya Mya", "name_my": "ဒေါ်မြမြ", "phone": "09123456789", "email": "",
        "user": {"id": p.id, "full_name": p.full_name, "email": p.email},
        "students": [
            {"id": aung.id, "full_name": "Aung Myat", "name_my": "", "admission_no": "DPS-0001", "is_active": True,
             "relation": "mother", "pays_fees": False, "teachers_may_contact": False},
            {"id": su.id, "full_name": "Su Myat Noe", "name_my": "", "admission_no": "DPS-0002", "is_active": True,
             "relation": "mother", "pays_fees": True, "teachers_may_contact": True},
        ],
    }
    assert admin_client.get(GUARDIANS).data["results"][0] == r.data


def test_create_normalizes_phone_lowercases_email_and_audits(admin_client):
    r = admin_client.post(GUARDIANS, {"full_name": "Daw Mya Mya", "phone": "+95 9 123-456-789", "email": "Mya@Example.COM"}, format="json")
    assert r.status_code == 201
    assert (r.data["phone"], r.data["email"], r.data["name_my"], r.data["user"], r.data["students"]) == ("09123456789", "mya@example.com", "", None, [])
    assert AuditLog.objects.get(action="guardian.created").changes == {
        "full_name": [None, "Daw Mya Mya"], "name_my": [None, ""], "phone": [None, "09123456789"], "email": [None, "mya@example.com"],
    }


@pytest.mark.parametrize("phone", ["01 234 567", "0912345"])
def test_landline_and_short_numbers_are_refused(admin_client, phone):
    r = admin_client.post(GUARDIANS, {"full_name": "Daw Mya Mya", "phone": phone}, format="json")
    assert (r.status_code, r.data) == (400, {"phone": [PHONE_INVALID]})


def test_phone_and_email_are_not_unique(admin_client):
    body = {"full_name": "Daw Mya Mya", "phone": "09123456789", "email": "home@example.com"}
    assert admin_client.post(GUARDIANS, body, format="json").status_code == 201
    assert admin_client.post(GUARDIANS, {**body, "full_name": "U Ba"}, format="json").status_code == 201


def test_search_by_name_burmese_name_email_and_phone_in_any_format(admin_client, school):
    g = make_guardian(school, name_my="ဒေါ်မြမြ", email="mya@example.com")
    make_guardian(school, "U Ba", phone="09999999999")
    ids = lambda q: [row["id"] for row in admin_client.get(GUARDIANS, {"search": q}).data["results"]]
    for q in ("09 123", "+959123", "၀၉၁၂၃", "mya mya", "မြမြ", "MYA@"):
        assert ids(q) == [g.id], q
    assert ids("0998") == []


def test_list_is_school_scoped_and_paginated(admin_client, school, other_school):
    make_guardian(other_school, "Elsewhere")
    for n in range(21):
        make_guardian(school, f"Guardian {n:02d}")
    r = admin_client.get(GUARDIANS)
    assert r.data["count"] == 21 and len(r.data["results"]) == 20
    assert "Elsewhere" not in [row["full_name"] for row in r.data["results"]]
    assert [row["full_name"] for row in r.data["results"]][:2] == ["Guardian 00", "Guardian 01"]


def test_another_schools_guardian_is_404_for_every_route(admin_client, other_school, make_user):
    login = make_user("x@other.test", role=Role.PARENT, school=other_school)
    free = make_user("free@other.test", role=Role.PARENT, school=other_school)
    other = make_guardian(other_school, user=login)
    url = f"{GUARDIANS}{other.id}/"
    assert admin_client.get(url).status_code == 404
    assert admin_client.patch(url, {"full_name": "X"}, format="json").status_code == 404
    assert admin_client.delete(url).status_code == 404
    assert admin_client.post(f"{url}link-account/", {"user": free.id}, format="json").status_code == 404
    assert admin_client.post(f"{url}unlink-account/").status_code == 404
    other.refresh_from_db()
    assert (other.full_name, other.user_id) == ("Daw Mya Mya", login.id)
    assert not AuditLog.objects.exists()


def test_update_audits_only_real_changes(admin_client, school, make_user):
    g = make_guardian(school); p1 = make_user("p1@demo.test", role=Role.PARENT)
    url = f"{GUARDIANS}{g.id}/"
    assert admin_client.patch(url, {"phone": "09 123 456 789"}, format="json").status_code == 200
    assert not AuditLog.objects.filter(action="guardian.updated").exists()
    assert admin_client.patch(url, {"full_name": "Daw Mya Mya Win"}, format="json").status_code == 200
    assert AuditLog.objects.get(action="guardian.updated").changes == {"full_name": ["Daw Mya Mya", "Daw Mya Mya Win"]}
    r = admin_client.patch(url, {"user": p1.id}, format="json")
    assert r.status_code == 200 and r.data["user"] is None
    g.refresh_from_db(); assert g.user is None
    assert AuditLog.objects.filter(action="guardian.updated").count() == 1


def test_delete_guardian_with_links_is_blocked(admin_client, school):
    g = make_guardian(school)
    link_guardian(make_student(school, "DPS-0001"), g); link_guardian(make_student(school, "DPS-0002", "Su Myat Noe"), g)
    r = admin_client.delete(f"{GUARDIANS}{g.id}/")
    assert (r.status_code, r.data) == (400, {"detail": "Can't delete this guardian. It is still used by: guardian links (2).", "used_by": {"guardianlink": 2}})
    assert Guardian.objects.filter(pk=g.pk).exists() and not AuditLog.objects.filter(action="guardian.deleted").exists()


def test_delete_unlinked_guardian(admin_client, school):
    g = make_guardian(school)
    assert admin_client.delete(f"{GUARDIANS}{g.id}/").status_code == 204
    assert not Guardian.objects.exists() and AuditLog.objects.filter(action="guardian.deleted").count() == 1


def test_student_delete_blocked_by_guardian_links(admin_client, school):
    s = make_student(school); enrol(s, make_section(make_year(school), make_grade(school)))
    link_guardian(s, make_guardian(school)); link_guardian(s, make_guardian(school, "U Ba"))
    r = admin_client.delete(f"/api/admin/students/{s.id}/")
    assert (r.status_code, r.data) == (400, {
        "detail": "Can't delete this student. It is still used by: enrolments (1), guardian links (2).",
        "used_by": {"enrollment": 1, "guardianlink": 2},
    })


def test_account_options_lists_free_active_parents_of_this_school(admin_client, school, other_school, make_user):
    p1 = make_user("p1@demo.test", role=Role.PARENT, full_name="Daw Hla")
    make_guardian(school, user=make_user("p2@demo.test", role=Role.PARENT))
    make_user("p3@demo.test", role=Role.PARENT, is_active=False)
    make_user("x@other.test", role=Role.PARENT, school=other_school)
    make_user("s1@demo.test", role=Role.STUDENT)
    r = admin_client.get(f"{GUARDIANS}account-options/")
    assert r.data == [{"id": p1.id, "full_name": "Daw Hla", "email": "p1@demo.test"}]


def test_link_account_links_and_audits(admin_client, school, make_user):
    g = make_guardian(school); p1 = make_user("p1@demo.test", role=Role.PARENT)
    r = admin_client.post(f"{GUARDIANS}{g.id}/link-account/", {"user": p1.id}, format="json")
    assert r.status_code == 200 and r.data["user"]["email"] == "p1@demo.test"
    assert AuditLog.objects.get(action="guardian.account_linked").changes == {"user": [None, "p1@demo.test"]}


@pytest.mark.parametrize("kind", ["faculty_role", "inactive_parent", "other_school_parent"])
def test_link_account_requires_an_active_parent_of_this_school(admin_client, school, other_school, make_user, kind):
    u = {
        "faculty_role": lambda: make_user("t@demo.test"),
        "inactive_parent": lambda: make_user("off@demo.test", role=Role.PARENT, is_active=False),
        "other_school_parent": lambda: make_user("x@other.test", role=Role.PARENT, school=other_school),
    }[kind]()
    g = make_guardian(school)
    r = admin_client.post(f"{GUARDIANS}{g.id}/link-account/", {"user": u.id}, format="json")
    assert r.status_code == 400 and "user" in r.data
    g.refresh_from_db(); assert g.user is None


def test_link_account_refuses_a_taken_login(admin_client, school, make_user):
    p1 = make_user("p1@demo.test", role=Role.PARENT)
    make_guardian(school, user=p1); g2 = make_guardian(school, "U Ba")
    r = admin_client.post(f"{GUARDIANS}{g2.id}/link-account/", {"user": p1.id}, format="json")
    assert (r.status_code, r.data) == (400, {"detail": "This account is already linked to another guardian."})


def test_link_account_asks_to_unlink_first(admin_client, school, make_user):
    g1 = make_guardian(school, user=make_user("p1@demo.test", role=Role.PARENT))
    p2 = make_user("p2@demo.test", role=Role.PARENT)
    r = admin_client.post(f"{GUARDIANS}{g1.id}/link-account/", {"user": p2.id}, format="json")
    assert (r.status_code, r.data) == (400, {"detail": "Unlink the current account first."})


def test_link_account_race_is_caught(admin_client, school, make_user, monkeypatch):
    p1 = make_user("p1@demo.test", role=Role.PARENT)
    make_guardian(school, user=p1); g2 = make_guardian(school, "U Ba")
    monkeypatch.setattr(services, "guardian_login_taken", lambda user: False)
    r = admin_client.post(f"{GUARDIANS}{g2.id}/link-account/", {"user": p1.id}, format="json")
    assert (r.status_code, r.data) == (400, {"detail": GUARDIAN_ACCOUNT_TAKEN})
    g2.refresh_from_db(); assert g2.user is None
    assert not AuditLog.objects.filter(action="guardian.account_linked").exists()


def test_unlink_account_keeps_the_guardian_and_audits(admin_client, school, make_user):
    g = make_guardian(school, user=make_user("p1@demo.test", role=Role.PARENT))
    r = admin_client.post(f"{GUARDIANS}{g.id}/unlink-account/")
    assert r.status_code == 200 and r.data["user"] is None and Guardian.objects.filter(pk=g.pk).exists()
    assert AuditLog.objects.get(action="guardian.account_unlinked").changes == {"user": ["p1@demo.test", None]}
    r = admin_client.post(f"{GUARDIANS}{g.id}/unlink-account/")
    assert (r.status_code, r.data) == (400, {"detail": "This guardian has no linked account."})


def test_schema_run_does_not_touch_the_school(school):
    view = GuardianViewSet(); view.swagger_fake_view = True
    assert list(view.get_queryset()) == []
