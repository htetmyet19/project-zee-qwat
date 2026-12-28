import pytest
from academic_factories import make_student
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.db.models import ProtectedError
from django.test import RequestFactory
from guardian_factories import link_guardian, make_guardian

from apps.accounts.models import Role
from apps.audit.models import AuditAction
from apps.students.admin import GuardianAdmin
from apps.students.models import Guardian, GuardianLink, GuardianRelation
from apps.students.phone import normalize_mm_phone, phone_search_fragment


@pytest.mark.parametrize("typed, saved", [
    ("09123456789", "09123456789"), ("09 123 456 789", "09123456789"), ("+959123456789", "09123456789"),
    ("+95 9 123-456-789", "09123456789"), ("၀၉၁၂၃၄၅၆၇၈၉", "09123456789"), ("091234567", "091234567"),
    (" 09‑1234‑5678 ", "0912345678"),  # U+2011 dashes
])
def test_normalize_mm_phone_accepts(typed, saved):
    assert normalize_mm_phone(typed) == saved


@pytest.mark.parametrize("typed", ["", "0912345", "091234567890", "01 234 567", "+9501234567", "09abc456789", "9123456789",
                                   "０９１２３４５６７８９", "09١٢٣٤٥٦٧٨٩"])  # fullwidth and Arabic-Indic digits
def test_normalize_mm_phone_refuses(typed):
    assert normalize_mm_phone(typed) is None


def test_phone_search_fragment():
    assert [phone_search_fragment(t) for t in ("09 123", "+959123", "+95 9 123", "၀၉၁၂၃", "Daw Mya", "")] == \
        ["09123", "09123", "09123", "09123", "", ""]


def test_relation_codes_and_labels():
    assert GuardianRelation.values == ["mother", "father", "grandparent", "guardian"]
    assert GuardianRelation.GUARDIAN.label == "Other guardian"


def test_guardian_link_unique_per_student_and_guardian(school):
    s, g = make_student(school), make_guardian(school)
    link_guardian(s, g)
    with pytest.raises(IntegrityError):
        link_guardian(s, g, relation="father")


def test_one_fee_payer_per_student(school):
    s1, s2 = make_student(school, "DPS-0001"), make_student(school, "DPS-0002", full_name="Su Myat Noe")
    g1, g2 = make_guardian(school), make_guardian(school, "U Tun Tun", "09000000001")
    link_guardian(s1, g1, pays_fees=True); link_guardian(s2, g1, pays_fees=True)   # one payer per student, not per guardian
    link_guardian(s1, g2)                                                          # a second non-payer is fine
    with pytest.raises(IntegrityError):
        GuardianLink.objects.filter(student=s1, guardian=g2).update(pays_fees=True)


def test_links_protect_student_and_guardian(school):
    s, g = make_student(school), make_guardian(school); link_guardian(s, g)
    for obj in (s, g):
        with pytest.raises(ProtectedError):
            obj.delete()


def test_a_login_belongs_to_one_guardian(school, make_user):
    p = make_user("p@demo.test", role=Role.PARENT); make_guardian(school, user=p)
    with pytest.raises(IntegrityError):
        make_guardian(school, "Other", "09000000002", user=p)


def test_deleting_a_login_keeps_the_guardian(school, make_user):
    p = make_user("p@demo.test", role=Role.PARENT); g = make_guardian(school, user=p)
    p.delete(); g.refresh_from_db()
    assert g.user is None


def test_guardians_sort_by_name_then_phone(school):
    b = make_guardian(school, "U Ba", "09000000002"); a2 = make_guardian(school, "Daw Aye", "09000000009")
    a1 = make_guardian(school, "Daw Aye", "09000000001")
    assert list(Guardian.objects.all()) == [a1, a2, b]


def test_guardian_audit_actions_follow_student_account_unlinked():
    values = list(AuditAction.values); i = values.index("student.account_unlinked")
    assert values[i + 1:i + 9] == [
        "guardian.created", "guardian.updated", "guardian.deleted", "guardian.account_linked",
        "guardian.account_unlinked", "guardian_link.created", "guardian_link.updated", "guardian_link.deleted",
    ]


def test_django_admin_cannot_add_guardians():
    """The admin form hides the phone, so adds go through the API, which requires it."""
    request = RequestFactory().get("/admin/students/guardian/add/")
    request.user = get_user_model()(is_superuser=True, is_staff=True, is_active=True)
    model_admin = GuardianAdmin(Guardian, admin.site)
    assert model_admin.has_add_permission(request) is False
    assert model_admin.has_change_permission(request) is True
    assert model_admin.has_delete_permission(request) is True
