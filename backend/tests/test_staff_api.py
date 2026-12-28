from datetime import date

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient
from staff_factories import close, make_staff, mark

from apps.accounts.models import Role, User
from apps.audit.models import AuditLog
from apps.staff.api import StaffMemberViewSet
from apps.staff.models import StaffMember
from apps.staff.serializers import StaffMemberSerializer

STAFF = "/api/admin/staff/"
BODY = {
    "staff_code": "S-001", "full_name": "U Aung Naing", "name_my": "ဦးအောင်နိုင်", "position": "Driver",
    "position_my": "ယာဉ်မောင်း", "staff_type": "non_teaching", "joined_on": "2024-06-03", "phone": "09 400 000 011",
}


@pytest.fixture(autouse=True)
def today(monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 12, 28))


@pytest.fixture
def post(admin_client):
    def _post(**kw):
        return admin_client.post(STAFF, {**BODY, **kw}, format="json")

    return _post


def names(response):
    return [row["full_name"] for row in response.data["results"]]


def test_create_staff_with_defaults_is_audited(admin_client):
    r = admin_client.post(STAFF, BODY, format="json")
    assert r.status_code == 201 and set(r.data) == {"id", "staff_code", "full_name", "name_my", "position", "position_my", "staff_type",
        "joined_on", "left_on", "phone", "email", "address", "is_active", "status", "user", "created_at"}
    assert {k: r.data[k] for k in ("left_on", "email", "address", "is_active", "status", "user")} == {
        "left_on": None, "email": "", "address": "", "is_active": True, "status": "active", "user": None}
    assert AuditLog.objects.get(action="staff.created").changes["joined_on"] == [None, "2024-06-03"]


def test_staff_validation(admin_client, other_school, post):
    make_staff(other_school, "S-001")                                                    # same code elsewhere is fine
    assert post().status_code == 201
    assert post(staff_code=" S-001 ").data == {"staff_code": ["Staff code S-001 is already used."]}
    assert post(staff_code="S-002", phone="09 ၄၀၀").data == {"phone": ["Use digits, spaces, + and - only."]}
    assert post(staff_code="S-003", phone="+-").data == {"phone": ["Use digits, spaces, + and - only."]}
    assert post(staff_code="S-004", phone="+95 9-400 011").status_code == 201
    assert post(staff_code="S-005", left_on="2024-06-02").data == {"left_on": ["The leaving date can't be before the joined date."]}
    assert "staff_code" in post(staff_code="X" * 21).data and "email" in post(staff_code="S-006", email="nope").data
    assert "phone" in admin_client.post(STAFF, {k: v for k, v in BODY.items() if k != "phone"}, format="json").data


def test_dates_cannot_cut_off_marks_or_move_into_a_closed_month(admin_client, school, post):
    s = make_staff(school, joined_on=date(2026, 1, 5)); mark(s, date(2026, 11, 3))
    patch = lambda **kw: admin_client.patch(f"{STAFF}{s.id}/", kw, format="json")
    assert patch(joined_on="2026-11-04").data == {"joined_on": ["The joined date can't be after this person's first attendance mark (2026-11-03)."]}
    assert patch(left_on="2026-11-02").data == {"left_on": ["The leaving date can't be before this person's last attendance mark (2026-11-03)."]}
    close(school, 2026, 11)
    assert patch(phone="09 1").status_code == 200                                          # an edit that keeps left_on empty
    assert patch(is_active=False).status_code == 200
    assert patch(left_on="2026-11-20").data == {"left_on": ["November 2026 is closed. Its attendance can't change."]}
    assert patch(left_on="2026-12-20").status_code == 200
    assert post(joined_on="2020-01-06").status_code == 201                                  # R7: a create isn't checked


def test_staff_code_race_returns_400_detail(school, post, monkeypatch):
    make_staff(school, "S-001")
    monkeypatch.setattr(StaffMemberSerializer, "validate", lambda self, attrs: attrs)
    r = post()
    assert r.status_code == 400 and r.data == {"detail": "Staff code S-001 is already used."}
    assert StaffMember.objects.count() == 1 and not AuditLog.objects.filter(action="staff.created").exists()


def test_list_search_filters_status_and_order(admin_client, school, make_user):
    make_staff(school, "T-001", "Zaw Lin", position="Science teacher", user=make_user("t1@demo.test"))
    make_staff(school, "S-001", "Aung Naing", staff_type="non_teaching", position="Driver", phone="09 777 000", name_my="အောင်နိုင်")
    make_staff(school, "S-002", "Mya Sein", staff_type="non_teaching", position="Cleaner", left_on=date(2026, 12, 27))
    make_staff(school, "S-003", "Hla Hla", staff_type="non_teaching", position="Cleaner", left_on=date(2026, 12, 28))
    make_staff(school, "S-004", "Thein Win", staff_type="non_teaching", position="Guard", is_active=False)
    get = lambda query="": admin_client.get(f"{STAFF}{query}")
    assert names(get()) == ["Aung Naing", "Hla Hla", "Mya Sein", "Thein Win", "Zaw Lin"]
    assert names(get("?status=active")) == ["Aung Naing", "Hla Hla", "Zaw Lin"]
    assert names(get("?status=left")) == ["Mya Sein"]
    assert names(get("?status=inactive")) == ["Thein Win"]
    assert names(get("?staff_type=teaching")) == names(get("?login=linked")) == ["Zaw Lin"]
    assert len(names(get("?login=none"))) == 4
    for term in ("driver", "777", "s-001", "အောင်"):
        assert names(get(f"?search={term}")) == ["Aung Naing"], term
    assert [row["status"] for row in get("?search=Mya").data["results"]] == ["left"]
    assert get("?status=gone").data == {"status": ["Choose one of: active, left, inactive."]}
    assert get("?staff_type=x").data == {"staff_type": ["Choose one of: teaching, non_teaching."]}
    assert get("?login=x").data == {"login": ["Choose one of: linked, none."]}


def test_list_pages_hold_20(admin_client, school):
    for i in range(21):
        make_staff(school, f"S-{i:03d}")
    r = admin_client.get(STAFF)
    assert (r.data["count"], len(r.data["results"])) == (21, 20)


def test_create_with_user_links_it_in_the_same_transaction(post, make_user):
    u = make_user("t1@demo.test", full_name="Daw Hnin Wai")
    assert post(user=u.id).data["user"] == {"id": u.id, "email": "t1@demo.test", "full_name": "Daw Hnin Wai", "role": "faculty", "is_active": True}
    assert list(AuditLog.objects.order_by("id").values_list("action", flat=True)) == ["staff.created", "staff.account_linked"]
    assert post(staff_code="S-002", user=u.id).data == {"user": ["This login is already linked to another staff member."]}


@pytest.mark.parametrize("role", [Role.FACULTY, Role.FINANCE, Role.SCHOOL_ADMIN])
def test_create_with_each_staff_role(post, make_user, role):
    assert post(user=make_user("x@demo.test", role=role).id).status_code == 201


@pytest.mark.parametrize("kind", ["other_school", "student", "parent", "inactive"])
@pytest.mark.parametrize("way", ["create", "link"])
def test_refuses_other_logins(admin_client, school, other_school, make_user, post, way, kind):
    u = {
        "other_school": lambda: make_user("x@other.test", school=other_school),
        "student": lambda: make_user("s@demo.test", role=Role.STUDENT),
        "parent": lambda: make_user("p@demo.test", role=Role.PARENT),
        "inactive": lambda: make_user("off@demo.test", is_active=False),
    }[kind]()
    if way == "create":
        r = post(user=u.id)
        assert r.status_code == 400 and "user" in r.data and not StaffMember.objects.exists()
    else:
        s = make_staff(school)
        r = admin_client.post(f"{STAFF}{s.id}/link-account/", {"user": u.id}, format="json")
        assert r.status_code == 400 and "user" in r.data
        s.refresh_from_db(); assert s.user is None


def test_update_is_a_diff_user_is_read_only_and_noop_writes_nothing(admin_client, school, make_user):
    u = make_user("t1@demo.test"); s = make_staff(school, user=u)
    body = {"position": "Head teacher", "user": None}
    r = admin_client.patch(f"{STAFF}{s.id}/", body, format="json")
    assert r.status_code == 200 and r.data["user"]["id"] == u.id
    s.refresh_from_db(); assert s.user == u
    assert AuditLog.objects.get(action="staff.updated").changes == {"position": ["Teacher", "Head teacher"]}
    assert admin_client.patch(f"{STAFF}{s.id}/", body, format="json").status_code == 200
    assert AuditLog.objects.filter(action="staff.updated").count() == 1


def test_staff_edit_locks_the_school_row(admin_client, school):
    s = make_staff(school)
    with CaptureQueriesContext(connection) as ctx:
        assert admin_client.patch(f"{STAFF}{s.id}/", {"phone": "09 2"}, format="json").status_code == 200
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)


def test_link_unlink_and_account_options(admin_client, school, other_school, make_user):
    make_staff(school, "T-001", user=make_user("a@demo.test", full_name="Aye"))
    bo = make_user("b@demo.test", role=Role.FINANCE, full_name="Bo")
    User.objects.filter(pk=bo.pk).update(phone="09 111 222")
    make_user("c@demo.test", role=Role.SCHOOL_ADMIN, full_name="Cho")
    make_user("d@demo.test", full_name="Dee", is_active=False)
    make_user("e@demo.test", role=Role.PARENT, full_name="Ei")
    make_user("x@other.test", school=other_school, full_name="Xan")
    options = admin_client.get(f"{STAFF}account-options/").data
    assert [o["full_name"] for o in options] == ["Bo", "Cho", "Demo Admin"]
    assert options[0] == {"id": bo.id, "full_name": "Bo", "email": "b@demo.test", "phone": "09 111 222", "role": "finance"}
    s = make_staff(school, "S-001", "Aung Naing", staff_type="non_teaching")
    r = admin_client.post(f"{STAFF}{s.id}/link-account/", {"user": bo.id}, format="json")
    assert r.status_code == 200 and r.data["user"]["role"] == "finance"
    assert AuditLog.objects.get(action="staff.account_linked").changes == {"user": [None, "b@demo.test"]}
    r = admin_client.post(f"{STAFF}{s.id}/unlink-account/")
    assert r.status_code == 200 and r.data["user"] is None and StaffMember.objects.filter(pk=s.pk).exists()
    assert AuditLog.objects.get(action="staff.account_unlinked").changes == {"user": ["b@demo.test", None]}


def test_a_login_whose_role_changed_keeps_its_link(admin_client, school, make_user):
    u = make_user("t1@demo.test"); s = make_staff(school, user=u)
    User.objects.filter(pk=u.pk).update(role=Role.PARENT)
    assert admin_client.get(f"{STAFF}{s.id}/").data["user"]["role"] == "parent"


def test_delete_with_marks_is_blocked_and_without_is_audited(admin_client, school):
    s = make_staff(school); mark(s, date(2026, 12, 21)); mark(s, date(2026, 12, 22))
    assert admin_client.delete(f"{STAFF}{s.id}/").data == {
        "detail": "Can't delete this staff member. It is still used by: staff attendance (2).", "used_by": {"staffattendance": 2}}
    assert StaffMember.objects.filter(pk=s.pk).exists() and not AuditLog.objects.filter(action="staff.deleted").exists()
    free = make_staff(school, "T-002", "U Min Thu")
    assert admin_client.delete(f"{STAFF}{free.id}/").status_code == 204
    assert AuditLog.objects.get(action="staff.deleted").target_id == str(free.pk)


@pytest.mark.parametrize("method,suffix", [("get", ""), ("patch", ""), ("delete", ""), ("post", "link-account/"), ("post", "unlink-account/")])
def test_other_school_staff_is_404(admin_client, other_school, method, suffix):
    victim = make_staff(other_school)
    assert getattr(admin_client, method)(f"{STAFF}{victim.id}/{suffix}", {"full_name": "Hacked"}, format="json").status_code == 404
    victim.refresh_from_db(); assert victim.full_name == "Daw Hnin Wai"


@pytest.mark.parametrize("role", [Role.FINANCE, Role.FACULTY, Role.STUDENT, Role.PARENT])
@pytest.mark.parametrize("url", [STAFF, f"{STAFF}account-options/"])
def test_signed_out_401_and_other_roles_403(api_client, make_user, url, role):
    assert api_client.get(url).status_code == 401
    c = APIClient(); c.force_login(make_user("u@demo.test", role=role))
    assert c.get(url).status_code == 403


def test_scoped_serializer_without_a_request_has_empty_querysets(make_user):
    make_user("t1@demo.test")
    assert StaffMemberSerializer().fields["user"].queryset.count() == 0


def test_update_saves_the_row_read_under_the_lock_not_a_stale_copy(admin_client, school, monkeypatch):
    s = make_staff(school, joined_on=date(2026, 1, 5))                      # the view loads left_on=None
    close(school, 2026, 12)
    load = StaffMemberViewSet.get_object

    def stale_get_object(view):
        staff = load(view)
        StaffMember.objects.filter(pk=staff.pk).update(left_on=date(2026, 12, 20))   # another PATCH commits meanwhile
        return staff

    monkeypatch.setattr(StaffMemberViewSet, "get_object", stale_get_object)
    r = admin_client.patch(f"{STAFF}{s.id}/", {"phone": "09 2"}, format="json")
    assert r.status_code == 200 and r.data["left_on"] == "2026-12-20"
    s.refresh_from_db(); assert (s.left_on, s.phone) == (date(2026, 12, 20), "09 2")   # not reverted into closed December
    assert AuditLog.objects.get(action="staff.updated").changes == {"phone": ["09 400 000 001", "09 2"]}
