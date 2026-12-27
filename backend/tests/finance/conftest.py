import datetime

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.finance import ledger, operations
from apps.finance.models import FinanceMember, FiscalPeriod, MoneyAccount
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

    def call(self, role, method, path, data=None, form=False, ok=True):
        path, _, query = path.partition("?")
        path = f"/api/finance/{path}/" + (f"?{query}" if query else "")
        response = getattr(self.clients[role], method)(path, data, format="multipart" if form else "json")
        if ok:
            assert response.status_code < 300, response.data
        return response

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
