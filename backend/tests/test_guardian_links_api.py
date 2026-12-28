from academic_factories import make_student
from django.db import connection
from django.test.utils import CaptureQueriesContext
from guardian_factories import link_guardian, make_guardian

from apps.audit.models import AuditLog
from apps.students import services
from apps.students.models import Guardian, GuardianLink
from apps.students.phone import PHONE_INVALID
from apps.students.serializers import CHOOSE_GUARDIAN, GUARDIAN_ALREADY_LINKED, GuardianLinkSerializer

LINKS = "/api/admin/guardian-links/"
PAYER_RACE = "Another guardian was just made the fee payer. Reload and try again."


def test_create_link_with_an_existing_guardian(admin_client, school):
    s, g = make_student(school), make_guardian(school)
    r = admin_client.post(LINKS, {"student": s.id, "guardian": g.id, "relation": "mother"}, format="json")
    assert r.status_code == 201
    assert (r.data["student"], r.data["guardian"], r.data["pays_fees"], r.data["teachers_may_contact"]) == (s.id, g.id, False, False)
    assert r.data["guardian_detail"] == {"id": g.id, "full_name": "Daw Mya Mya", "name_my": "", "phone": "09123456789", "email": "", "user": None}
    assert (r.data["student_name"], r.data["student_name_my"], r.data["student_admission_no"]) == ("Aung Myat", "", "DPS-0001")
    assert r.data["other_students"] == [] and "new_guardian" not in r.data
    assert AuditLog.objects.get(action="guardian_link.created").changes == {
        "student": [None, s.id], "guardian": [None, g.id], "relation": [None, "mother"], "pays_fees": [None, False],
        "teachers_may_contact": [None, False],
    }


def test_create_link_with_a_new_guardian(admin_client, school):
    s = make_student(school)
    r = admin_client.post(LINKS, {"student": s.id, "new_guardian": {"full_name": "U Tun Tun", "phone": "09 000 000 001"},
                                  "relation": "father", "pays_fees": True}, format="json")
    assert r.status_code == 201 and r.data["pays_fees"] is True
    g = Guardian.objects.get()
    assert (g.phone, g.school, r.data["guardian"]) == ("09000000001", school, g.id)
    assert list(AuditLog.objects.order_by("id").values_list("action", flat=True)) == ["guardian.created", "guardian_link.created"]


def test_new_guardian_errors_are_nested(admin_client, school):
    s = make_student(school)
    r = admin_client.post(LINKS, {"student": s.id, "new_guardian": {"full_name": "U Tun Tun", "phone": "123"}, "relation": "father"}, format="json")
    assert (r.status_code, r.data) == (400, {"new_guardian": {"phone": [PHONE_INVALID]}})
    assert Guardian.objects.count() == 0


def test_exactly_one_of_guardian_or_new_guardian(admin_client, school):
    s, g = make_student(school), make_guardian(school)
    both = {"student": s.id, "guardian": g.id, "new_guardian": {"full_name": "U Tun Tun", "phone": "09000000001"}, "relation": "father"}
    neither = {"student": s.id, "relation": "father"}
    for body in (both, neither):
        r = admin_client.post(LINKS, body, format="json")
        assert (r.status_code, r.data) == (400, {"guardian": [CHOOSE_GUARDIAN]})
    assert Guardian.objects.count() == 1 and not GuardianLink.objects.exists()


def test_already_linked(admin_client, school):
    s, g = make_student(school), make_guardian(school); link_guardian(s, g)
    r = admin_client.post(LINKS, {"student": s.id, "guardian": g.id, "relation": "father"}, format="json")
    assert (r.status_code, r.data) == (400, {"guardian": ["This guardian is already linked to this student."]})


def test_already_linked_race_returns_detail(admin_client, school, monkeypatch):
    s, g = make_student(school), make_guardian(school); link_guardian(s, g)
    monkeypatch.setattr(GuardianLinkSerializer, "validate", lambda self, attrs: attrs)
    r = admin_client.post(LINKS, {"student": s.id, "guardian": g.id, "relation": "father"}, format="json")
    assert (r.status_code, r.data) == (400, {"detail": GUARDIAN_ALREADY_LINKED})
    assert GuardianLink.objects.count() == 1


def test_payer_race_returns_detail_and_leaves_no_guardian(admin_client, school, monkeypatch):
    s = make_student(school); link_guardian(s, make_guardian(school), pays_fees=True)
    monkeypatch.setattr(services, "move_fee_payer", lambda **kwargs: None)
    r = admin_client.post(LINKS, {"student": s.id, "new_guardian": {"full_name": "U Tun Tun", "phone": "09000000001"},
                                  "relation": "father", "pays_fees": True}, format="json")
    assert (r.status_code, r.data) == (400, {"detail": PAYER_RACE})
    assert Guardian.objects.count() == 1 and not AuditLog.objects.exists()


def test_other_schools_ids_in_the_body_are_400(admin_client, school, other_school):
    s, g = make_student(school), make_guardian(school)
    r = admin_client.post(LINKS, {"student": make_student(other_school).id, "guardian": g.id, "relation": "mother"}, format="json")
    assert r.status_code == 400 and "student" in r.data
    r = admin_client.post(LINKS, {"student": s.id, "guardian": make_guardian(other_school).id, "relation": "mother"}, format="json")
    assert r.status_code == 400 and "guardian" in r.data
    theirs = link_guardian(make_student(other_school, "X-1"), make_guardian(other_school))
    url = f"{LINKS}{theirs.id}/"
    assert admin_client.get(url).status_code == 404
    assert admin_client.patch(url, {"relation": "father"}, format="json").status_code == 404
    assert admin_client.delete(url).status_code == 404
    theirs.refresh_from_db(); assert theirs.relation == "mother"
    assert not GuardianLink.objects.filter(school=school).exists() and not AuditLog.objects.exists()


def test_student_and_guardian_are_fixed_after_create(admin_client, school):
    s, g = make_student(school), make_guardian(school)
    s2, g2 = make_student(school, "DPS-0002", "Su Myat Noe"), make_guardian(school, "U Ba")
    link = link_guardian(s, g)
    r = admin_client.patch(f"{LINKS}{link.id}/", {"student": s2.id, "guardian": g2.id, "relation": "grandparent",
                                                   "new_guardian": {"full_name": "X", "phone": "09000000001"}}, format="json")
    assert r.status_code == 200 and (r.data["student"], r.data["guardian"], r.data["relation"]) == (s.id, g.id, "grandparent")
    link.refresh_from_db(); assert (link.student_id, link.guardian_id) == (s.id, g.id)
    assert Guardian.objects.count() == 2
    assert AuditLog.objects.get(action="guardian_link.updated").changes == {"relation": ["mother", "grandparent"]}


def test_ticking_pays_fees_moves_the_payer(admin_client, school):
    s = make_student(school)
    a = link_guardian(s, make_guardian(school), pays_fees=True)
    b = link_guardian(s, make_guardian(school, "U Ba"), relation="father")
    r = admin_client.patch(f"{LINKS}{b.id}/", {"pays_fees": True}, format="json")
    assert r.status_code == 200 and r.data["pays_fees"] is True
    a.refresh_from_db(); b.refresh_from_db(); assert (a.pays_fees, b.pays_fees) == (False, True)
    updates = AuditLog.objects.filter(action="guardian_link.updated")
    assert updates.get(target_id=str(a.id)).changes == {"pays_fees": [True, False]}
    assert updates.get(target_id=str(b.id)).changes == {"pays_fees": [False, True]}


def test_creating_a_payer_link_moves_the_payer(admin_client, school):
    s = make_student(school); a = link_guardian(s, make_guardian(school), pays_fees=True)
    g = make_guardian(school, "U Ba")
    r = admin_client.post(LINKS, {"student": s.id, "guardian": g.id, "relation": "father", "pays_fees": True}, format="json")
    assert r.status_code == 201 and r.data["pays_fees"] is True
    a.refresh_from_db(); assert a.pays_fees is False
    assert AuditLog.objects.get(action="guardian_link.updated", target_id=str(a.id)).changes == {"pays_fees": [True, False]}
    assert AuditLog.objects.get(action="guardian_link.created").changes["pays_fees"] == [None, True]


def test_moving_the_payer_locks_the_student_row(admin_client, school):
    s = make_student(school); link_guardian(s, make_guardian(school), pays_fees=True)
    b = link_guardian(s, make_guardian(school, "U Ba"))
    with CaptureQueriesContext(connection) as ctx:
        assert admin_client.patch(f"{LINKS}{b.id}/", {"pays_fees": True}, format="json").status_code == 200
    assert any("FOR UPDATE" in q["sql"] and "students_student" in q["sql"] for q in ctx.captured_queries)


def test_links_list_payer_first_then_guardian_name(admin_client, school):
    s, s2 = make_student(school), make_student(school, "DPS-0002", "Su Myat Noe")
    aye = make_guardian(school, "Daw Aye")
    link_guardian(s, aye); link_guardian(s, make_guardian(school, "U Zaw"), pays_fees=True)
    link_guardian(s, make_guardian(school, "Daw Khin"))
    link_guardian(s2, aye, relation="grandparent")
    names = lambda q: [r["guardian_detail"]["full_name"] for r in admin_client.get(f"{LINKS}?{q}").data["results"]]
    assert names(f"student={s.id}") == ["U Zaw", "Daw Aye", "Daw Khin"]
    assert [r["student"] for r in admin_client.get(f"{LINKS}?guardian={aye.id}").data["results"]] == [s.id, s2.id]
    r = admin_client.get(f"{LINKS}?student=x")
    assert (r.status_code, r.data) == (400, {"student": ["Enter a whole number."]})


def _student_with_guardians(school, n, prefix):
    """A student with ``n`` guardians, each also linked to two other students."""
    s = make_student(school, f"{prefix}-0", f"{prefix} child")
    for i in range(n):
        g = make_guardian(school, f"{prefix} guardian {i}")
        link_guardian(s, g)
        for j in (1, 2):
            link_guardian(make_student(school, f"{prefix}-{i}-{j}", f"{prefix} sibling {i}{j}"), g)
    return s


def test_other_students_lists_the_siblings(admin_client, school, other_school):
    s1, s2 = make_student(school), make_student(school, "DPS-0002", "Su Myat Noe")
    g = make_guardian(school); link_guardian(s1, g); link_guardian(s2, g)
    GuardianLink.objects.create(school=other_school, student=make_student(other_school, "X-1", "Elsewhere"), guardian=g, relation="mother")
    row = admin_client.get(f"{LINKS}?student={s1.id}").data["results"][0]
    assert row["other_students"] == [{"id": s2.id, "full_name": "Su Myat Noe", "name_my": ""}]
    counts = []
    for s in (_student_with_guardians(school, 1, "A"), _student_with_guardians(school, 5, "B")):
        with CaptureQueriesContext(connection) as ctx:
            r = admin_client.get(f"{LINKS}?student={s.id}")
        assert [len(row["other_students"]) for row in r.data["results"]] == [2] * r.data["count"]
        counts.append(len(ctx.captured_queries))
    assert counts[0] == counts[1]


def test_a_link_may_be_added_to_an_inactive_student(admin_client, school):
    s, g = make_student(school, is_active=False), make_guardian(school)
    assert admin_client.post(LINKS, {"student": s.id, "guardian": g.id, "relation": "guardian"}, format="json").status_code == 201


def test_relation_must_be_one_of_the_four(admin_client, school):
    s, g = make_student(school), make_guardian(school)
    r = admin_client.post(LINKS, {"student": s.id, "guardian": g.id, "relation": "uncle"}, format="json")
    assert r.status_code == 400 and "relation" in r.data


def test_unlinking_deletes_the_link_keeps_the_guardian_and_audits(admin_client, school):
    s, g = make_student(school), make_guardian(school); link = link_guardian(s, g, pays_fees=True)
    assert admin_client.delete(f"{LINKS}{link.id}/").status_code == 204
    assert not GuardianLink.objects.exists() and Guardian.objects.filter(pk=g.pk).exists()
    assert AuditLog.objects.get(action="guardian_link.deleted").changes == {
        "student": [s.id, None], "guardian": [g.id, None], "relation": ["mother", None], "pays_fees": [True, None],
        "teachers_may_contact": [False, None],
    }
