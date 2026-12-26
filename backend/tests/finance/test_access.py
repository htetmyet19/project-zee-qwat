import threading
import uuid

import pytest
from django.db import connection
from django.urls import get_resolver
from rest_framework.test import APIClient

from apps.finance import billing
from apps.finance.models import Invoice, Payment

LISTS = [
    "students", "fee-categories", "fee-structures", "invoices", "payments", "extensions", "concessions", "corrections", "suppliers",
    "expense-categories", "expenses", "salaries", "advances", "payroll", "budgets", "reconciliations", "statement", "accounts",
    "journals", "periods", "settings", "money-accounts", "audit",
]


def rows(response):
    return response.data if isinstance(response.data, list) else response.data["results"]


def test_every_registered_list_is_covered_here():
    from apps.finance.urls import router

    assert sorted(LISTS) == sorted(prefix for prefix, _, _ in router.registry)
    assert get_resolver()


def test_no_list_or_record_leaks_to_another_school(desk, other):
    desk.bill()
    desk.pay(100)
    desk.staff()
    found = 0
    for name in LISTS:
        mine = {r["id"] for r in rows(desk.call("admin", "get", name))}
        theirs = {r["id"] for r in rows(other.call("admin", "get", name))}
        assert not mine & theirs, name
        for pk in list(mine)[:1]:
            found += 1
            assert other.call("admin", "get", f"{name}/{pk}", ok=False).status_code == 404, name
    assert found > 8


def test_writes_cannot_point_at_another_school(desk, other):
    invoice = desk.bill()
    today = str(desk.today)
    pay = {"student": desk.student.pk, "account": other.cash.pk, "date": today, "amount": 5, "request_key": str(uuid.uuid4())}
    tries = [
        ("payments", pay), ("payments", {**pay, "student": other.student.pk, "account": desk.cash.pk}),
        ("invoices/bill", {"installment": desk.parts[0].pk, "date": today}),
        ("extensions", {"invoice": invoice.pk, "new_due_date": "2099-01-01", "reason": "x"}),
        ("corrections", {"kind": "credit_note", "invoice": invoice.pk, "amount": 5, "reason": "x"}),
        (f"students/{desk.student.pk}/options", {"categories": []}),
    ]
    for path, data in tries:
        assert other.call("admin", "post", path, data, ok=False).status_code in (400, 404), path
    assert other.call("admin", "post", "invoices/remind", {"invoices": [invoice.pk]}).data["count"] == 0
    assert Payment.objects.count() == 0


def test_approval_stays_inside_the_school(desk, other):
    invoice = desk.bill()
    item = desk.call("cashier", "post", "corrections", {"kind": "credit_note", "invoice": invoice.pk, "amount": 5, "reason": "x"}).data
    assert other.approve("admin", "correction", item["id"], ok=False).status_code == 400
    assert other.call("admin", "get", "approvals").data == []


def test_nobody_approves_their_own_request(desk):
    invoice = desk.bill()
    for role in ("manager", "admin"):
        item = desk.call(role, "post", "corrections", {"kind": "credit_note", "invoice": invoice.pk, "amount": 5, "reason": "x"}).data
        assert item["approval"]["own"] and not item["approval"]["can_decide"]
        assert desk.approve(role, "correction", item["id"], ok=False).status_code == 400
    invoice.refresh_from_db()
    assert invoice.credited == 0


def test_large_refunds_and_discounts_need_the_admin(desk):
    invoice = desk.bill()
    Invoice.objects.filter(pk=invoice.pk).update(total=900000, balance=900000)
    item = desk.call("clerk", "post", "corrections", {"kind": "credit_note", "invoice": invoice.pk, "amount": 200000, "reason": "x"}).data
    assert item["approval"]["needs"] == "admin"
    assert desk.approve("manager", "correction", item["id"], ok=False).status_code == 400
    desk.approve("admin", "correction", item["id"])


def test_roles_only_open_their_own_screens(desk):
    for role in ("faculty", "parent"):
        for name in LISTS + ["lookups", "dashboard", "approvals", "reports/income"]:
            assert desk.call(role, "get", name, ok=False).status_code == 403, name
    for name in ("payroll", "salaries", "advances", "journals", "accounts", "budgets", "audit", "settings", "concessions", "approvals"):
        assert desk.call("cashier", "get", name, ok=False).status_code == 403, name
    assert desk.call("cashier", "get", "reports/income", ok=False).status_code == 404
    assert desk.call("cashier", "get", "dashboard").data["spent"] is None
    assert desk.call("clerk", "get", "audit", ok=False).status_code == 403
    assert APIClient().get("/api/finance/invoices/").status_code == 401


def test_a_finance_user_without_a_position_is_a_clerk_who_cannot_approve(desk):
    from apps.finance.models import FinanceMember

    assert not FinanceMember.objects.filter(user=desk.users["clerk"]).exists()
    assert desk.call("clerk", "get", "me").data["position"] == "clerk"
    assert desk.call("admin", "get", "me").data["position"] == "admin"
    invoice = desk.bill()
    item = desk.call("cashier", "post", "corrections", {"kind": "credit_note", "invoice": invoice.pk, "amount": 5, "reason": "x"}).data
    assert desk.approve("clerk", "correction", item["id"], ok=False).status_code == 400


def test_parent_sees_only_their_own_child(desk, other):
    desk.bill()
    other.bill()
    data = desk.call("parent", "get", "my-children").data
    assert [c["id"] for c in data["children"]] == [desk.student.pk] and len(data["messages"]) == 1
    assert desk.call("admin", "get", "my-children", ok=False).status_code == 403


def test_evidence_is_private(desk, other):
    from .test_operations import spend

    item = spend(desk, 100).data
    path = f"files/expense/{item['id']}"
    assert desk.call("cashier", "get", path)["Content-Type"] == "image/png"
    assert other.call("admin", "get", path, ok=False).status_code == 404
    assert desk.call("parent", "get", path, ok=False).status_code == 403


def test_errors_come_in_both_languages(desk):
    data = desk.call("cashier", "post", "payments", {}, ok=False).data
    assert data["fields"]["amount"]["my"] == "ဤအကွက်ကို ဖြည့်ပါ" and data["message"]["en"]


def test_a_person_changes_only_their_own_password(desk):
    from apps.audit.models import AuditLog

    user = desk.users["cashier"]
    user.set_password("a-long-pass-1")
    user.save()
    here, elsewhere = APIClient(), APIClient()
    for client in (here, elsewhere):
        assert client.login(email=user.email, password="a-long-pass-1")
    change = lambda current, new: here.post("/api/finance/password/", {"current": current, "new": new}, format="json").status_code  # noqa: E731
    assert [change("wrong", "b-long-pass-2"), change("a-long-pass-1", "short"), change("a-long-pass-1", "password123")] == [400] * 3
    assert change("a-long-pass-1", "a-long-pass-1") == 400
    assert change("a-long-pass-1", "b-long-pass-2") == 200
    assert here.get("/api/finance/me/").data["position"] == "cashier"
    assert elsewhere.get("/api/finance/me/").status_code == 401
    user.refresh_from_db()
    assert user.check_password("b-long-pass-2")
    entry = AuditLog.objects.get(action="finance.password")
    assert entry.actor == user and "long-pass" not in str(entry.changes)
    assert APIClient().post("/api/finance/password/", {"current": "x", "new": "y"}, format="json").status_code in (401, 403)


@pytest.mark.django_db(transaction=True)
def test_two_cashiers_at_once_cannot_overpay_an_invoice(desk):
    invoice = desk.bill()
    errors = []

    def work():
        try:
            for _ in range(3):
                billing.record_payment(desk.student, desk.users["cashier"], desk.cash, desk.today, 20000, uuid.uuid4())
        except Exception as error:
            errors.append(error)
        finally:
            connection.close()

    threads = [threading.Thread(target=work) for _ in range(4)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    invoice.refresh_from_db()
    assert not errors and invoice.balance == 0 and invoice.paid == invoice.total
    assert desk.balance("1000") == 240000 and -desk.balance("2100") == 240000 - invoice.total
    assert len(set(Payment.objects.values_list("number", flat=True))) == 12


@pytest.mark.django_db(transaction=True)
def test_payments_and_payouts_at_once_do_not_deadlock(desk):
    """Money in and money out touch the same drawer and month, so they must take their locks in one order."""
    from apps.finance import approvals, operations
    from apps.finance.models import Expense, ExpenseCategory

    billing.record_payment(desk.student, desk.users["cashier"], desk.cash, desk.today, 1000000, uuid.uuid4())
    category = ExpenseCategory.objects.filter(school=desk.school).first()
    ready = []
    for _ in range(24):
        item = operations.create_expense(
            desk.school, desk.users["clerk"], kind="expense", category=category, date=desk.today, description="x", amount=1000, evidence="x.png"
        )
        ready.append(approvals.decide(desk.users["manager"], "expense", item.pk, True))
    errors, start = [], threading.Barrier(6)

    def work(number):
        try:
            start.wait()
            for turn in range(8):
                if number % 2:
                    operations.pay_expense(ready[number // 2 * 8 + turn], desk.users["cashier"], desk.cash, desk.today)
                else:
                    billing.record_payment(desk.student, desk.users["cashier"], desk.cash, desk.today, 1000, uuid.uuid4())
        except Exception as error:
            errors.append(error)
        finally:
            connection.close()

    threads = [threading.Thread(target=work, args=(n,)) for n in range(6)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert not errors
    assert Expense.objects.filter(status="paid").count() == 24
    assert desk.balance("1000") == 1000000
