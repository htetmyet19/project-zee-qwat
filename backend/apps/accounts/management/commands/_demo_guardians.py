"""Guardian demo data for ``seed_demo``: the demo school's guardians, their links
to the 20 demo students, and one guardian in North Demo School.

Idempotent. Guardians are matched by (school, phone): the oldest row with the
seeded phone is updated, otherwise one is created. Phone isn't unique (a
household may share one), so this doesn't use ``update_or_create``, which would
raise once an admin gives a second guardian a seeded phone. Links are matched
by (student, guardian). Writes no audit entries (it's seed data, not an admin's
action).

Before setting a seeded value it releases anything an admin's edits left
holding it, so a re-seed never hits a unique constraint: another guardian
linked to the ``parent1`` or ``parent2`` login loses its login, and another
payer link on a seeded payer's student is unticked. A re-seed therefore resets
the seeded guardians and links; rows an admin added are kept.

Every Burmese name below is marked for review by a native speaker.
"""

from apps.students.models import Guardian, GuardianLink, GuardianRelation, Student

MOTHER, FATHER = GuardianRelation.MOTHER, GuardianRelation.FATHER

# (full_name, name_my, email, relation, login index into ``parent_users`` or None,
#  admission numbers, pays_fees, teachers_may_contact). Demo guardian n (1-based,
# in this order) gets phone 0900000nnnn.
FAMILY_GUARDIANS = [
    ("U Tun Tun", "ဦးထွန်းထွန်း", "tun.tun@demo.zeeqwat.test", FATHER, 0,  # Burmese: native review pending
     ["DPS-0001", "DPS-0002"], True, True),
    ("Daw Khin Myat", "ဒေါ်ခင်မြတ်", "", MOTHER, None,  # Burmese: native review pending
     ["DPS-0001", "DPS-0002"], False, False),
    ("Daw Mya Mya", "ဒေါ်မြမြ", "", MOTHER, 1,  # Burmese: native review pending
     ["DPS-0003"], True, True),
    ("U Kyaw Soe", "", "", FATHER, None, ["DPS-0013", "DPS-0014"], True, True),
    ("Daw Aye Aye", "", "", GuardianRelation.GRANDPARENT, None, ["DPS-0015"], True, True),
    ("Daw Wah Wah", "", "", MOTHER, None, ["DPS-0020"], False, True),
]

# One guardian each, payer and contact ticked: mother for "Daw", father for "U".
SINGLE_GUARDIANS = [
    "Daw Thin Thin",
    "U Aung Naing",
    "Daw Nilar",
    "U Soe Win",
    "Daw Moe Moe",
    "U Win Naing",
    "Daw San San",
    "U Myint Oo",
    "Daw Cho Cho",
    "Daw Yin Yin",
    "U Than Htike",
    "Daw Khin Khin",
    "U Htay Aung",
]
SINGLE_ADMISSION_NOS = [f"DPS-{i:04d}" for i in (*range(4, 13), *range(16, 20))]

# The North Demo School guardian, for isolation tests.
NORTH_GUARDIAN = ("U Aung Kyaw", "09000000020", FATHER, "NDS-0001")


def _demo_rows():
    """Every demo school guardian as (phone, full_name, name_my, email, relation,
    login index, admission numbers, pays_fees, teachers_may_contact)."""
    rows = list(FAMILY_GUARDIANS)
    for full_name, admission_no in zip(SINGLE_GUARDIANS, SINGLE_ADMISSION_NOS, strict=True):
        relation = FATHER if full_name.startswith("U ") else MOTHER
        rows.append((full_name, "", "", relation, None, [admission_no], True, True))
    return [(f"0900000{n:04d}", *row) for n, row in enumerate(rows, start=1)]


def seed_guardians(demo, north, parent_users) -> None:
    """Create or refresh the guardian demo data. ``parent_users`` are parent1 and
    parent2 of the demo school, in that order.
    """
    for phone, full_name, name_my, email, relation, login, admission_nos, pays, contact in _demo_rows():
        user = parent_users[login] if login is not None else None
        guardian = _guardian(demo, phone, full_name, name_my=name_my, email=email, user=user)
        for admission_no in admission_nos:
            student = Student.objects.get(school=demo, admission_no=admission_no)
            _link(student, guardian, relation, pays_fees=pays, teachers_may_contact=contact)

    full_name, phone, relation, admission_no = NORTH_GUARDIAN
    guardian = _guardian(north, phone, full_name)
    student = Student.objects.get(school=north, admission_no=admission_no)
    _link(student, guardian, relation, pays_fees=True, teachers_may_contact=True)


def _guardian(school, phone, full_name, *, name_my="", email="", user=None) -> Guardian:
    """Update the oldest guardian of ``school`` with ``phone``, or create one.

    A seeded login held by another guardian is released first.
    """
    guardian = Guardian.objects.filter(school=school, phone=phone).order_by("pk").first()
    if user is not None:
        holders = Guardian.objects.filter(user=user)
        if guardian is not None:
            holders = holders.exclude(pk=guardian.pk)
        holders.update(user=None)
    if guardian is None:
        guardian = Guardian(school=school, phone=phone)
    guardian.full_name = full_name
    guardian.name_my = name_my
    guardian.email = email
    guardian.user = user
    guardian.save()
    return guardian


def _link(student, guardian, relation, *, pays_fees, teachers_may_contact) -> None:
    """Upsert the (student, guardian) link. For a payer, the student's other payer
    link is unticked first (at most one payer per student).
    """
    if pays_fees:
        GuardianLink.objects.filter(student=student, pays_fees=True).exclude(
            guardian=guardian
        ).update(pays_fees=False)
    GuardianLink.objects.update_or_create(
        student=student,
        guardian=guardian,
        defaults={
            "school": student.school,
            "relation": relation,
            "pays_fees": pays_fees,
            "teachers_may_contact": teachers_may_contact,
        },
    )
