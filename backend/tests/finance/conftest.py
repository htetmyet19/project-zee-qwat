import datetime
import uuid

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academics.models import AcademicYear, Branch, Grade
from apps.accounts.models import User
from apps.faculty.models import Staff, StaffAttendance
from apps.finance import approvals, ledger, operations
from apps.finance.models import FeeCategory, FeeItem, FeeStructure, FinanceMember, FiscalPeriod, Installment, MoneyAccount, SalaryProfile
from apps.schools.models import School
from apps.students.models import Guardian, Student

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


@pytest.fixture(autouse=True)
def private_media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


class Desk:
    """One school with a user per role and helpers that go through the real API."""

    def __init__(self, tag):
        today = timezone.localdate()
        self.today = today
        self.school = School.objects.create(name=tag, code=tag)
        self.branch = Branch.objects.create(school=self.school, name_en="Main", name_my="Main")
        self.users, self.clients = {}, {}
        for role in ("admin", "manager", "clerk", "cashier", "faculty", "parent"):
            shared = {"admin": "school_admin", "faculty": "faculty", "parent": "parent"}.get(role, "finance")
            user = User.objects.create_user(f"{role}@{tag}.test", role, role=shared, school=self.school)
            if shared == "finance" and role != "clerk":  # a clerk needs no row
                FinanceMember.objects.create(school=self.school, user=user, position=role)
            self.users[role] = user
            self.clients[role] = APIClient()
            self.clients[role].force_authenticate(user)
        start = today.replace(month=1, day=1)
        ledger.setup_school(self.school, start)
        operations.add_fiscal_year(self.school, self.users["admin"], start)
        self.cash = MoneyAccount.objects.get(school=self.school)
        self.bank = ledger.add_money_account(self.school, None, name_en="Bank", name_my="Bank", kind="bank")
        self.year = AcademicYear.objects.create(school=self.school, name_en="Y", name_my="Y", start=start, end=today.replace(month=12, day=31))
        self.grade = Grade.objects.create(school=self.school, name_en="G1", name_my="G1", order=1)
        guardian = Guardian.objects.create(school=self.school, name_en="Parent", name_my="Parent", user=self.users["parent"])
        self.student = Student.objects.create(
            school=self.school, branch=self.branch, grade=self.grade, guardian=guardian, admission_year=self.year, code="S1", name_en="A", name_my="A"
        )
        self.fees = {c.kind: c for c in FeeCategory.objects.filter(school=self.school)}
        self.structure = FeeStructure.objects.create(
            school=self.school, academic_year=self.year, grade=self.grade, effective_from=start, status="published", late_fee=5000, grace_days=0
        )
        for kind, amount in (("tuition", 100000), ("admission", 20000), ("hostel", 50000)):
            FeeItem.objects.create(structure=self.structure, category=self.fees[kind], amount=amount)
        self.parts = [
            Installment.objects.create(structure=self.structure, order=i, percent=p, due_date=today)
            for i, p in enumerate(("33.33", "33.33", "33.34"), 1)
        ]

    def call(self, role, method, path, data=None, form=False, ok=True):
        path, _, query = path.partition("?")
        path = f"/api/finance/{path}/" + (f"?{query}" if query else "")
        response = getattr(self.clients[role], method)(path, data, format="multipart" if form else "json")
        if ok:
            assert response.status_code < 300, response.data
        return response

    def bill(self, part=0, **extra):
        self.call("clerk", "post", "invoices/bill", {"installment": self.parts[part].pk, "date": str(self.today), **extra})
        return self.student.invoices.order_by("-id").first()

    def pay(self, amount, role="cashier", account=None, reference="", key=None, **kw):
        data = {
            "student": self.student.pk, "account": (account or self.cash).pk, "date": str(self.today), "amount": amount,
            "reference": reference, "request_key": str(key or uuid.uuid4()),
        }
        return self.call(role, "post", "payments", {**data, **kw.pop("data", {})}, **kw)

    def approve(self, role, kind, pk, decision="approve", ok=True, note=""):
        return self.call(role, "post", f"approvals/{kind}/{pk}/{decision}", {"note": note}, ok=ok)

    def balance(self, code):
        from apps.finance.models import Account

        return ledger.ledger_balance(Account.objects.get(school=self.school, code=code))

    def staff(self, base=300000, unpaid=0):
        person = Staff.objects.create(school=self.school, code="T1", name_en="T", name_my="T", position_en="Teacher", position_my="Teacher")
        SalaryProfile.objects.create(school=self.school, staff=person, base=base, allowance=30000, deduction=6000)
        StaffAttendance.objects.create(staff=person, month=self.today.replace(day=1), working_days=20, unpaid_leave_days=unpaid, approved=True)
        return person

    def periods(self):
        return FiscalPeriod.objects.filter(school=self.school)


@pytest.fixture
def desk(db):
    return Desk("one")


@pytest.fixture
def other(db):
    return Desk("two")


@pytest.fixture
def yesterday():
    return timezone.localdate() - datetime.timedelta(days=1)
