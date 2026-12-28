import dataclasses
from datetime import date
from types import SimpleNamespace

import pytest
from academic_factories import assign, enrol, make_grade, make_section, make_student, make_subject, make_year
from django.contrib.auth.models import AnonymousUser
from guardian_factories import link_guardian, make_guardian

from apps.accounts.models import Role
from apps.students.models import GuardianLink
from apps.students.selectors import (
    GuardianContact,
    children_for_parent,
    fee_payer,
    guardian_contacts,
    guardian_for_user,
    guardians_for,
    parent_can_see_student,
    siblings,
)


@pytest.fixture
def world(school, other_school, make_user):
    year = make_year(school)
    kg = make_grade(school, "KG", 0)
    ct = make_user("ct@demo.test", full_name="Class Teacher")
    t1 = make_user("t1@demo.test", full_name="Teacher One")
    t4 = make_user("t4@demo.test", full_name="Teacher Four")
    kg_a = make_section(year, kg, "A", class_teacher=ct)
    kg_b = make_section(year, kg, "B")
    myanmar = make_subject(school, "Myanmar", "MYA")
    assign(kg_a, myanmar, t1)
    assign(kg_b, myanmar, t4)

    student_login = make_user("aung@demo.test", role=Role.STUDENT, full_name="Aung Myat")
    aung = make_student(school, "DPS-0001", "Aung Myat", user=student_login)
    su = make_student(school, "DPS-0002", "Su Myat Noe")
    left = make_student(school, "DPS-0005", "Kaung Khant", is_active=False)
    may = make_student(school, "DPS-0004", "May Thu")
    enrol(aung, kg_a); enrol(su, kg_b); enrol(may, kg_a)
    enrol(left, kg_a, end_date=date(2026, 7, 31))  # left, then deactivated

    p1 = make_user("p1@demo.test", role=Role.PARENT, full_name="U Tun Tun")
    tun = make_guardian(school, "U Tun Tun", "09000000001", name_my="ဦးထွန်းထွန်း", email="tun.tun@demo.test", user=p1)
    khin = make_guardian(school, "Daw Khin Myat", "09000000002")
    for student in (aung, su, left):
        link_guardian(student, tun, "father", pays_fees=True, teachers_may_contact=True)
        link_guardian(student, khin, "mother")

    return SimpleNamespace(
        school=school, other_school=other_school, make_user=make_user, ct=ct, t1=t1, t4=t4,
        student_login=student_login, aung=aung, su=su, left=left, may=may, p1=p1, tun=tun, khin=khin,
        admin=make_user("admin@demo.test", role=Role.SCHOOL_ADMIN),
        finance=make_user("finance@demo.test", role=Role.FINANCE),
        super_admin=make_user("super@zeeqwat.test", role=Role.SUPER_ADMIN, school=None),
        other_admin=make_user("admin@other.test", role=Role.SCHOOL_ADMIN, school=other_school),
        other_teacher=make_user("teacher@other.test", role=Role.FACULTY, school=other_school),
    )


def _tun(w):
    return GuardianContact(w.tun.id, "U Tun Tun", "ဦးထွန်းထွန်း", "father", "09000000001", "tun.tun@demo.test")


def _khin(w):
    return GuardianContact(w.khin.id, "Daw Khin Myat", "", "mother", "09000000002", "")


def test_children_for_parent_and_parent_can_see_student(world):
    w = world
    assert list(children_for_parent(w.p1)) == [w.aung, w.left, w.su]  # left is inactive and left: still listed
    assert parent_can_see_student(w.p1, w.aung) and parent_can_see_student(w.p1, w.left)
    assert not parent_can_see_student(w.p1, w.may)
    assert guardian_for_user(w.p1) == w.tun


def test_parent_helpers_need_a_parent_role_and_a_guardian_record(world):
    w = world
    w.p1.role = Role.FACULTY; w.p1.save()
    assert list(children_for_parent(w.p1)) == []
    assert guardian_for_user(w.p1) is None
    assert not parent_can_see_student(w.p1, w.aung)
    lone = w.make_user("p2@demo.test", role=Role.PARENT)
    assert list(children_for_parent(lone)) == []
    assert guardian_for_user(lone) is None
    assert not parent_can_see_student(lone, w.aung)


def test_parent_helpers_never_cross_schools(world):
    w = world
    parent = w.make_user("p3@demo.test", role=Role.PARENT)
    other_student = make_student(w.other_school, "OS-0001", "Other Child")
    stray = make_guardian(w.other_school, "U Stray", "09000000099", user=parent)
    link_guardian(other_student, stray, "father", pays_fees=True)
    assert list(children_for_parent(parent)) == []
    assert guardian_for_user(parent) is None
    assert not parent_can_see_student(parent, other_student)


def test_guardians_for_orders_payer_first_and_carries_this_link(world):
    w = world
    rows = list(guardians_for(w.aung))
    assert [g.full_name for g in rows] == ["U Tun Tun", "Daw Khin Myat"]
    assert (rows[0].relation, rows[0].pays_fees, rows[0].teachers_may_contact) == ("father", True, True)
    assert (rows[1].relation, rows[1].pays_fees, rows[1].teachers_may_contact) == ("mother", False, False)
    # A third student where Daw Khin Myat pays and U Tun Tun doesn't: each row carries this link only.
    third = make_student(w.school, "DPS-0009", "Ye Yint")
    link_guardian(third, w.tun, "guardian")
    link_guardian(third, w.khin, "mother", pays_fees=True)
    rows = list(guardians_for(third))
    assert [(g.full_name, g.relation, g.pays_fees) for g in rows] == [
        ("Daw Khin Myat", "mother", True), ("U Tun Tun", "guardian", False),
    ]


def test_fee_payer(world):
    w = world
    assert fee_payer(w.aung) == w.tun
    unpaid = make_student(w.school, "DPS-0010", "Thiri Aung")
    link_guardian(unpaid, w.khin, "mother")
    assert fee_payer(unpaid) is None
    assert fee_payer(w.may) is None


def test_siblings_each_once_without_the_student(world):
    w = world
    zin = make_student(w.school, "DPS-0018", "Zin Mar", is_active=False)
    link_guardian(zin, w.khin, "mother")
    assert list(siblings(w.aung)) == [w.left, w.su, zin]
    assert list(siblings(w.may)) == []


MATRIX = [
    ("admin", "aung", ["tun", "khin"]),
    ("finance", "aung", ["tun", "khin"]),
    ("t1", "aung", ["tun"]),
    ("ct", "aung", ["tun"]),
    ("t1", "left", ["tun"]),
    ("t4", "aung", []),
    ("student_login", "aung", []),
    ("p1", "aung", []),
    ("super_admin", "aung", []),
    ("other_admin", "aung", []),
    ("other_teacher", "aung", []),
    ("anonymous", "aung", []),
]


@pytest.mark.parametrize(("who", "student", "expected"), MATRIX, ids=[f"{m[0]}-{m[1]}" for m in MATRIX])
def test_guardian_contacts_matrix(world, who, student, expected):
    w = world
    for_user = AnonymousUser() if who == "anonymous" else getattr(w, who)
    contacts = {"tun": _tun(w), "khin": _khin(w)}
    assert guardian_contacts(getattr(w, student), for_user) == [contacts[name] for name in expected]


def test_guardian_contact_is_frozen(world):
    contact = guardian_contacts(world.aung, world.admin)[0]
    with pytest.raises(dataclasses.FrozenInstanceError):
        contact.phone = "x"


def test_helpers_ignore_rows_of_another_school(world):
    w = world
    stray = make_guardian(w.other_school, "U Stray", "09000000099")
    # A link stamped with another school, on one of this school's students.
    GuardianLink.objects.create(
        school=w.other_school, student=w.aung, guardian=stray, relation="father", teachers_may_contact=True,
    )
    # A link stamped with this school, to another school's guardian.
    GuardianLink.objects.create(
        school=w.school, student=w.may, guardian=stray, relation="father", pays_fees=True, teachers_may_contact=True,
    )
    assert [g.full_name for g in guardians_for(w.aung)] == ["U Tun Tun", "Daw Khin Myat"]
    assert list(guardians_for(w.may)) == []
    assert fee_payer(w.may) is None
    assert list(siblings(w.aung)) == [w.left, w.su]
    assert list(siblings(w.may)) == []
    assert guardian_contacts(w.aung, w.admin) == [_tun(w), _khin(w)]
    assert guardian_contacts(w.may, w.admin) == []
