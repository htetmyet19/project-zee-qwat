import datetime
import uuid

import pytest
from academic_factories import enrol, make_grade, make_section, make_student, make_year
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.finance import ledger, operations
from apps.finance.models import FeeCategory, FeeItem, FeeStructure, FinanceMember, FiscalPeriod, Installment, MoneyAccount
from apps.schools.models import School

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


def read_file(response):
    """The bytes of a file answer. Closes the file; response.close() would also close the test's database connection."""
    content = b"".join(response.streaming_content)
    for close in response._resource_closers:
        close()
    return content


@pytest.fixture(autouse=True)
def private_media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


class Desk:
    """One school with a user per role and helpers that go through the real API."""

    def __init__(self, tag):
        today = timezone.localdate()
        self.today = today
        self.school = School.objects.create(name=tag, code=tag)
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
        self.year = make_year(self.school, "Y", start, today.replace(month=12, day=31))
        self.grade = make_grade(self.school, "G1", 1)
        self.section = make_section(self.year, self.grade)
        self.student = make_student(self.school, "S1", "A")
        self.enrolment = enrol(self.student, self.section)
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
