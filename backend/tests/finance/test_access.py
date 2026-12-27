import threading
import uuid

import pytest
from django.db import connection
from django.urls import get_resolver
from rest_framework.exceptions import APIException
from rest_framework.test import APIClient

from apps.finance import approvals, billing, operations
from apps.finance.models import Account, Expense, ExpenseCategory, FinanceMember, Invoice, JournalEntry, Payment

from .conftest import read_file
from .test_operations import fund, spend

LISTS = [
    "students", "fee-categories", "fee-structures", "invoices", "payments", "extensions", "concessions", "corrections", "suppliers", "expense-categories", "expenses", "budgets", "reconciliations", "statement", "accounts", "journals", "periods",
    "settings", "money-accounts", "audit",
]


def rows(response):
    return response.data if isinstance(response.data, list) else response.data["results"]


def test_every_registered_list_is_covered_here():
    from apps.finance.urls import router

    assert sorted(LISTS) == sorted(prefix for prefix, _, _ in router.registry)
    assert get_resolver()


def test_evidence_is_private(desk, other):
    item = spend(desk, 100).data
    path = f"files/expense/{item['id']}"
    file = desk.call("cashier", "get", path)
    assert file["Content-Type"] == "image/png" and read_file(file)
    assert other.call("admin", "get", path, ok=False).status_code == 404
    assert desk.call("parent", "get", path, ok=False).status_code == 403


def test_no_list_or_record_leaks_to_another_school(desk, other):
    fund(desk)
    spend(desk, 100)
    desk.bill()
    desk.pay(100)
    found = 0
    for name in LISTS:
        mine = {r["id"] for r in rows(desk.call("admin", "get", name))}
        theirs = {r["id"] for r in rows(other.call("admin", "get", name))}
        assert not mine & theirs, name
        for pk in list(mine)[:1]:
            found += 1
            assert other.call("admin", "get", f"{name}/{pk}", ok=False).status_code == 404, name
    assert found > 10


def test_writes_cannot_point_at_another_school(desk, other):
    today = str(desk.today)
    category = ExpenseCategory.objects.filter(school=desk.school).first()
    ours, theirs = (Account.objects.get(school=d.school, code="4040").pk for d in (desk, other))
    budget = {"name_en": "B", "name_my": "B", "kind": "annual", "start": today, "end": today, "lines": [{"category": category.pk, "amount": 5}]}
    tries = [
        ("budgets", budget), ("expense-categories", {"name_en": "x", "name_my": "x", "account": category.account_id}),
        ("reconciliations", {"account": desk.cash.pk, "date": today, "counted": 0}),
        ("journals", {"date": today, "memo": "x", "lines": [{"account": ours, "debit": 5}, {"account": theirs, "credit": 5}]}),
    ]
    for path, data in tries:
        assert other.call("manager", "post", path, data, ok=False).status_code == 400, path
    assert spend(other, 5, ok=False, category=category.pk).status_code == 400
    pay = {"student": desk.student.pk, "account": other.cash.pk, "date": today, "amount": 5, "request_key": str(uuid.uuid4())}
    charge = {"category": other.fees["other"].pk, "amount": 5, "date": today, "due_date": today}
    fees = {
        "academic_year": other.year.pk, "grade": other.grade.pk, "effective_from": today,
        "items": [{"category": other.fees["tuition"].pk, "amount": 5}], "installments": [{"percent": 100, "due_date": today}],
    }
    for path, data in (
        ("payments", pay), ("payments", {**pay, "student": other.student.pk, "account": desk.cash.pk}),
        ("invoices/charge", {**charge, "student": desk.student.pk}),
        ("invoices/charge", {**charge, "student": other.student.pk, "category": desk.fees["other"].pk}),
        ("invoices/bill", {"installment": desk.parts[0].pk, "date": today}),
        ("fee-structures", {**fees, "grade": desk.grade.pk}), ("fee-structures", {**fees, "academic_year": desk.year.pk}),
    ):
        assert other.call("manager", "post", path, data, ok=False).status_code == 400, path
    assert other.call("manager", "post", f"students/{desk.student.pk}/options", {"categories": []}, ok=False).status_code == 404
    assert not JournalEntry.objects.exists() and not Expense.objects.exists() and not Payment.objects.exists()

    invoice = desk.bill()
    for path, data in (
        ("extensions", {"invoice": invoice.pk, "new_due_date": "2099-01-01", "reason": "x"}),
        ("corrections", {"kind": "credit_note", "invoice": invoice.pk, "amount": 5, "reason": "x"}),
    ):
        assert other.call("manager", "post", path, data, ok=False).status_code == 400, path
    assert other.call("manager", "post", f"invoices/{invoice.pk}/follow-up", {"note": "x"}, ok=False).status_code == 404

    item = spend(desk, 100).data
    desk.approve("manager", "expense", item["id"])
    payout = {"account": other.bank.pk, "date": today}
    assert desk.call("cashier", "post", f"expenses/{item['id']}/pay", payout, ok=False).status_code == 400
    assert other.call("manager", "post", f"expenses/{item['id']}/pay", payout, ok=False).status_code == 404


def test_approval_stays_inside_the_school(desk, other):
    item = spend(desk, 100).data
    assert other.approve("admin", "expense", item["id"], ok=False).status_code == 404
    assert other.call("admin", "get", "approvals").data == []
    assert [w["id"] for w in desk.call("admin", "get", "approvals").data] == [item["id"]]


def test_nobody_approves_their_own_request(desk):
    item = spend(desk, 100, role="manager").data
    assert item["approval"]["own"] and not item["approval"]["can_decide"]
    assert desk.approve("manager", "expense", item["id"], ok=False).status_code == 400
    # The API lets no school admin ask for money, but the rule must hold for them too.
    Expense.objects.filter(pk=item["id"]).update(created_by=desk.users["admin"])
    assert desk.approve("admin", "expense", item["id"], ok=False).status_code == 400
    assert desk.balance("5010") == 0


def test_large_refunds_and_discounts_need_the_admin(desk):
    invoice = desk.bill()
    Invoice.objects.filter(pk=invoice.pk).update(total=900000, balance=900000)
    item = desk.call("clerk", "post", "corrections", {"kind": "credit_note", "invoice": invoice.pk, "amount": 200000, "reason": "x"}).data
    assert item["approval"]["needs"] == "admin"
    assert desk.approve("manager", "correction", item["id"], ok=False).status_code == 400
    desk.approve("admin", "correction", item["id"])


def test_large_expenses_need_the_admin(desk):
    limit = desk.call("clerk", "get", "settings/current").data["expense_limit"]
    item = spend(desk, int(float(limit)) + 1).data
    assert item["approval"]["needs"] == "admin"
    assert desk.approve("manager", "expense", item["id"], ok=False).status_code == 400
    desk.approve("admin", "expense", item["id"])


def test_roles_only_open_their_own_screens(desk):
    for role in ("faculty", "parent"):
        for name in LISTS + ["me", "lookups", "dashboard", "approvals", "reports/income"]:
            assert desk.call(role, "get", name, ok=False).status_code == 403, name
    for name in ("journals", "accounts", "budgets", "audit", "settings", "concessions", "fee-categories", "approvals"):
        assert desk.call("cashier", "get", name, ok=False).status_code == 403, name
    data = desk.call("cashier", "get", "dashboard").data
    assert data["spent"] is None and data["budget"] is None and all(m["spent"] is None for m in data["trend"])
    assert desk.call("cashier", "get", "reports/income", ok=False).status_code == 404
    desk.call("cashier", "get", "reports/collections")
    assert desk.call("clerk", "get", "audit", ok=False).status_code == 403
    assert desk.call("clerk", "get", "reports/unknown", ok=False).status_code == 404
    assert APIClient().get("/api/finance/expenses/").status_code == 401


def test_a_finance_user_without_a_position_is_a_clerk_who_cannot_approve(desk):
    assert not FinanceMember.objects.filter(user=desk.users["clerk"]).exists()
    assert desk.call("clerk", "get", "me").data["position"] == "clerk"
    assert desk.call("admin", "get", "me").data["position"] == "admin"
    item = spend(desk, 100, role="cashier").data
    assert desk.approve("clerk", "expense", item["id"], ok=False).status_code == 400


def test_errors_come_in_both_languages(desk):
    data = desk.call("cashier", "post", "expenses", {}, ok=False).data
    assert data["fields"]["amount"]["my"] == "ဤအကွက်ကို ဖြည့်ပါ" and data["message"]["en"]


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
def test_payouts_at_once_cannot_spend_the_same_money_or_deadlock(desk):
    """Six people pay 24 expenses from one account at the same moment. There is money for 20 of them."""
    fund(desk, 20000)
    category = ExpenseCategory.objects.filter(school=desk.school).first()
    ready = []
    for _ in range(24):
        item = operations.create_expense(
            desk.school, desk.users["clerk"], kind="expense", category=category, date=desk.today, description="x", amount=1000, evidence="x.png"
        )
        ready.append(approvals.decide(desk.users["manager"], "expense", item.pk, True))
    refused, errors, start = [], [], threading.Barrier(6)

    def work(number):
        try:
            start.wait()
            for turn in range(4):
                try:
                    operations.pay_expense(ready[number * 4 + turn], desk.users["cashier"], desk.bank, desk.today)
                except APIException as error:
                    refused.append(error)
        except Exception as error:
            errors.append(error)
        finally:
            connection.close()

    threads = [threading.Thread(target=work, args=(n,)) for n in range(6)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    paid = Expense.objects.filter(status="paid")
    assert not errors and len(refused) == 4 and paid.count() == 20
    assert desk.balance("1001") == 0
    assert len(set(paid.values_list("voucher", flat=True))) == 20


def test_a_school_admin_reads_and_approves_but_writes_nothing_else(desk):
    fund(desk)
    category = ExpenseCategory.objects.get(school=desk.school, account__code="5010")
    today = str(desk.today)
    budget = {"name_en": "B", "name_my": "B", "kind": "annual", "start": today, "end": today, "lines": [{"category": category.pk, "amount": 5}]}
    waiting = desk.call("clerk", "post", "budgets", budget).data
    expense = spend(desk, 100).data
    desk.approve("manager", "expense", expense["id"])
    period = desk.periods().first()

    for name in LISTS:
        found = rows(desk.call("admin", "get", name))
        if found:
            desk.call("admin", "get", f"{name}/{found[0]['id']}")
    for path in ("me", "lookups", "dashboard", "approvals", "reports/income", "settings/current", f"periods/{period.pk}/check"):
        desk.call("admin", "get", path)

    # Every write that any view offers, so a new one cannot be forgotten here.
    from apps.finance.urls import router

    tried = 0
    for prefix, view, _ in router.registry:
        for name in view.write_roles:
            extra = getattr(view, name) if name != "create" else None
            method = "patch" if extra and "patch" in extra.mapping else "post"
            path = prefix if not extra else f"{prefix}/{extra.url_path}" if not extra.detail else f"{prefix}/1/{extra.url_path}"
            assert desk.call("admin", method, path, {}, ok=False).status_code == 403, path
            tried += 1
    assert tried > 28
    assert spend(desk, 100, role="admin", ok=False).status_code == 403
    payout = {"account": desk.bank.pk, "date": today}
    assert desk.call("admin", "post", f"expenses/{expense['id']}/pay", payout, ok=False).status_code == 403
    assert desk.call("admin", "post", f"periods/{period.pk}/close", ok=False).status_code == 403

    assert waiting["approval"]["needs"] == "admin"
    assert desk.approve("admin", "budget", waiting["id"]).data["status"] == "approved"


def test_the_shared_audit_log_gets_pairs_of_before_and_after(desk):
    from apps.audit.models import AuditLog

    item = spend(desk, 100).data
    desk.approve("manager", "expense", item["id"], note="fine")
    entries = AuditLog.objects.filter(school=desk.school, action__startswith="finance.")
    assert entries.count() >= 2
    for entry in entries:
        for pair in entry.changes.values():
            assert isinstance(pair, list) and len(pair) == 2, entry.changes
    approved = entries.get(action="finance.approve")
    assert approved.changes["label"][0] is None and item["number"] in approved.changes["label"][1]
    assert approved.changes["note"] == [None, "fine"]
    shown = desk.call("manager", "get", f"audit?q={item['number']}").data["results"]
    assert shown[0]["detail"] == {"note": "fine"} and item["number"] in shown[0]["label"]


def test_a_badly_formed_filter_finds_nothing(desk):
    assert rows(desk.call("clerk", "get", "journals?date__gte=yesterday")) == []
    assert rows(desk.call("clerk", "get", "journals?lines__account=x")) == []
