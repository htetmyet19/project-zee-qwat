import io

import pytest
from openpyxl import load_workbook

from apps.finance import ledger, operations
from apps.finance.models import Account, Expense, ExpenseCategory, FiscalPeriod, JournalEntry, JournalLine, StatementLine

from .conftest import PNG


def fund(desk, amount=2000000):
    lines = [(desk.bank.ledger, amount, 0), (Account.objects.get(school=desk.school, code="3000"), 0, amount)]
    book(desk, lines)


def book(desk, lines, ok=True):
    entry = ledger.draft_manual(desk.school, desk.users["clerk"], desk.today, "Opening", lines)
    return desk.approve("manager", "journal", entry.pk, ok=ok)


def income(desk, amount, account=None, ok=True):
    """Money that comes in without a bill, such as a donation in cash."""
    return book(desk, [((account or desk.cash).ledger, amount, 0), (Account.objects.get(school=desk.school, code="4040"), 0, amount)], ok)


def spend(desk, amount, role="clerk", ok=True, content=PNG, name="bill.png", **extra):
    from django.core.files.uploadedfile import SimpleUploadedFile

    category = ExpenseCategory.objects.filter(school=desk.school, account__code="5010").get()
    data = {
        "kind": "expense", "category": category.pk, "date": str(desk.today), "description": "Power", "amount": amount,
        "evidence": SimpleUploadedFile(name, content), **extra,
    }
    return desk.call(role, "post", "expenses", data, form=True, ok=ok)


def test_expense_from_request_to_payment(desk):
    fund(desk)
    item = spend(desk, 40000).data
    payout = {"account": desk.bank.pk, "date": str(desk.today)}
    assert desk.call("cashier", "post", f"expenses/{item['id']}/pay", payout, ok=False).status_code == 400
    desk.approve("manager", "expense", item["id"])
    assert desk.balance("5010") == 40000 and desk.balance("2000") == -40000
    paid = desk.call("cashier", "post", f"expenses/{item['id']}/pay", payout).data
    assert paid["voucher"] and desk.balance("2000") == 0 and desk.balance("1001") == 1960000


def test_cannot_pay_more_than_the_account_holds(desk):
    item = spend(desk, 40000).data
    desk.approve("manager", "expense", item["id"])
    payout = {"account": desk.bank.pk, "date": str(desk.today)}
    assert desk.call("cashier", "post", f"expenses/{item['id']}/pay", payout, ok=False).status_code == 400


def test_evidence_must_be_a_real_picture_or_pdf(desk):
    assert spend(desk, 100, content=b"<html>", ok=False).status_code == 400
    assert spend(desk, 100, name="bill.html", ok=False).status_code == 400


def test_over_budget_expense_needs_the_admin(desk):
    category = ExpenseCategory.objects.get(school=desk.school, account__code="5010")
    data = {
        "name_en": "B", "name_my": "B", "kind": "annual", "start": str(desk.today.replace(day=1)), "end": str(desk.today),
        "lines": [{"category": category.pk, "amount": 50000}],
    }
    budget = desk.call("clerk", "post", "budgets", data).data
    assert desk.approve("manager", "budget", budget["id"], ok=False).status_code == 400
    desk.approve("admin", "budget", budget["id"])
    small, big = spend(desk, 40000).data, spend(desk, 60000).data
    assert not small["over_budget"] and big["over_budget"]
    desk.approve("manager", "expense", small["id"])
    assert desk.approve("manager", "expense", big["id"], ok=False).status_code == 400
    desk.approve("admin", "expense", big["id"])
    usage = desk.call("clerk", "get", f"budgets/{budget['id']}").data["usage"][0]
    assert usage["committed"] == 100000 and usage["left"] == -50000

    revised = desk.call("clerk", "post", "budgets", {**data, "revises": budget["id"], "lines": [{"category": category.pk, "amount": 200000}]}).data
    desk.approve("admin", "budget", revised["id"])
    assert desk.call("clerk", "get", f"budgets/{budget['id']}").data["status"] == "replaced"


def test_two_expenses_that_fit_alone_cannot_overrun_the_budget_together(desk):
    category = ExpenseCategory.objects.get(school=desk.school, account__code="5010")
    lines = [{"category": category.pk, "amount": 50000}]
    data = {"name_en": "B", "name_my": "B", "kind": "annual", "start": str(desk.today), "end": str(desk.today), "lines": lines}
    budget = desk.call("clerk", "post", "budgets", data).data
    desk.approve("admin", "budget", budget["id"])
    first, second = spend(desk, 30000).data, spend(desk, 30000).data
    assert not first["over_budget"] and not second["over_budget"]
    desk.approve("manager", "expense", first["id"])
    # The list already says that the second one now needs the admin.
    shown = desk.call("manager", "get", f"expenses/{second['id']}").data
    assert shown["over_budget"] and shown["approval"]["needs"] == "admin" and not shown["approval"]["can_decide"]
    # The decision checks again by itself, whatever is stored.
    Expense.objects.filter(pk=second["id"]).update(over_budget=False)
    assert desk.approve("manager", "expense", second["id"], ok=False).status_code == 400
    desk.approve("admin", "expense", second["id"])
    assert Expense.objects.get(pk=second["id"]).over_budget

    # A bigger budget lets the manager decide again.
    third = spend(desk, 30000).data
    assert third["over_budget"]
    revised = desk.call("clerk", "post", "budgets", {**data, "revises": budget["id"], "lines": [{"category": category.pk, "amount": 200000}]}).data
    desk.approve("admin", "budget", revised["id"])
    desk.approve("manager", "expense", third["id"])


def test_cash_count_posts_the_difference_and_closes_the_drawer(desk):
    income(desk, 10000)
    data = {"account": desk.cash.pk, "date": str(desk.today), "counted": 9500}
    assert desk.call("cashier", "post", "reconciliations", data, ok=False).status_code == 400  # needs a reason
    item = desk.call("cashier", "post", "reconciliations", {**data, "note": "short change"}).data
    desk.approve("manager", "reconciliation", item["id"])
    assert desk.balance("1000") == 9500 and desk.balance("5900") == 500
    assert income(desk, 100, ok=False).status_code == 400  # drawer is closed for today


def test_changed_books_after_a_count_are_noticed(desk):
    income(desk, 10000)
    item = desk.call("cashier", "post", "reconciliations", {"account": desk.cash.pk, "date": str(desk.today), "counted": 10000}).data
    income(desk, 500)
    assert desk.approve("manager", "reconciliation", item["id"], ok=False).status_code == 400


def test_statement_import_matches_and_ignores_repeats(desk):
    from django.core.files.uploadedfile import SimpleUploadedFile

    fund(desk)
    income(desk, 7000, desk.bank)
    text = f"Date,Description,Amount\n{desk.today},Transfer A1,\"7,000\"\n{desk.today},Bank fee,-300\n"
    upload = lambda t: desk.call(  # noqa: E731
        "clerk", "post", "statement/upload", {"account": desk.bank.pk, "file": SimpleUploadedFile("s.csv", t.encode())}, form=True, ok=False
    )
    assert upload(text).data == {"added": 2, "repeated": 0, "matched": 1}
    assert upload(text).data == {"added": 0, "repeated": 2, "matched": 0}
    assert upload("a,b\n1,2\n").status_code == 400
    assert upload(f"Date,Description,Amount\n{desk.today},x,NaN\n").status_code == 400
    assert StatementLine.objects.count() == 2


def test_manual_journal_needs_balance_and_a_second_person(desk):
    other_income = Account.objects.get(school=desk.school, code="4040")
    line = lambda account, debit, credit: {"account": account.pk, "debit": debit, "credit": credit}  # noqa: E731
    data = {"date": str(desk.today), "memo": "Donation", "lines": [line(desk.bank.ledger, 500, 0), line(other_income, 0, 400)]}
    assert desk.call("clerk", "post", "journals", data, ok=False).status_code == 400
    data["lines"][1]["credit"] = 500
    entry = desk.call("clerk", "post", "journals", data).data
    assert desk.balance("4040") == 0
    desk.approve("manager", "journal", entry["id"])
    assert desk.balance("4040") == -500
    desk.call("manager", "post", f"journals/{entry['id']}/reverse")
    assert desk.balance("4040") == 0
    assert desk.call("manager", "post", f"journals/{entry['id']}/reverse", ok=False).status_code == 400


def test_closed_period_blocks_posting_and_year_end_moves_the_surplus(desk):
    fund(desk)
    income(desk, 53330)
    FiscalPeriod.objects.filter(school=desk.school, end__gte=desk.today).delete()
    FiscalPeriod.objects.filter(school=desk.school).update(status="closed")
    period = FiscalPeriod.objects.create(school=desk.school, start=desk.today.replace(day=1), end=desk.today, is_year_end=True)
    blocks = operations.closing_blocks(period)
    assert any("not ended" in b["en"] for b in blocks) and any("Reconcile Bank" in b["en"] for b in blocks)
    for account, counted in ((desk.bank, 2000000), (desk.cash, 53330)):
        data = {"account": account.pk, "date": str(desk.today), "counted": counted}
        desk.approve("manager", "reconciliation", desk.call("clerk", "post", "reconciliations", data).data["id"])
    # Only the calendar still blocks; pretend the last day has passed.
    from unittest import mock

    import datetime
    with mock.patch.object(operations.timezone, "localdate", return_value=desk.today + datetime.timedelta(days=1)):
        desk.call("manager", "post", f"periods/{period.pk}/close")
    assert desk.balance("4040") == 0 and desk.balance("3100") == -53330
    assert spend(desk, 100, ok=False).status_code == 400
    report = desk.call("manager", "get", "reports/income").data
    assert report["summary"]["amount"] == 53330  # the closing entry is not income


def test_waiting_expenses_and_journals_block_the_closing(desk):
    spend(desk, 100)
    desk.pay(5, account=desk.bank, reference="T1")
    ledger.draft_manual(desk.school, desk.users["clerk"], desk.today, "x", [(desk.cash.ledger, 5, 0), (desk.bank.ledger, 0, 5)])
    period = FiscalPeriod.objects.get(school=desk.school, start__lte=desk.today, end__gte=desk.today)
    assert any(b["en"].startswith("3 payments, expenses or journals") for b in operations.closing_blocks(period))


def test_excel_report_keeps_text_as_text(desk):
    income(desk, 100)
    Account.objects.filter(school=desk.school, code="4040").update(name_my="=1+1")
    response = desk.call("clerk", "get", "reports/income?file=xlsx&lang=my")
    sheet = load_workbook(io.BytesIO(response.content)).active
    assert sheet["B6"].value == "=1+1" and sheet["B6"].data_type != "f"


def test_dashboard_numbers_come_from_the_books(desk, other):
    fund(desk)
    income(desk, 9000)
    income(other, 1)
    item = spend(desk, 4000).data
    desk.approve("manager", "expense", item["id"])
    data = desk.call("clerk", "get", "dashboard").data
    assert (data["spent"], data["money"], data["to_pay"], data["budget"]) == (4000, 2009000, 1, None)
    assert data["trend"][-1] == {"month": desk.today.replace(day=1), "collected": 0, "spent": 4000} and len(data["trend"]) == 6
    assert {a["en"]: a["balance"] for a in data["accounts"]} == {"Cash office": 9000, "Bank": 2000000}


def test_demo_data_books_agree(db, settings):
    """The whole demo year goes through the services, so the ledger must agree with the lists."""
    from django.core.management import CommandError, call_command
    from django.db.models import Sum

    settings.DEBUG = True
    call_command("seed_finance")
    sums = JournalLine.objects.filter(entry__status="posted").aggregate(d=Sum("debit"), c=Sum("credit"))
    assert sums["d"] == sums["c"]
    payable = ledger.ledger_balance(Account.objects.get(code="2000"))
    assert -payable == Expense.objects.filter(status="approved").aggregate(s=Sum("amount"))["s"]
    numbers = sorted(int(n.split("-")[-1]) for n in JournalEntry.objects.exclude(number="").values_list("number", flat=True))
    assert numbers == list(range(1, len(numbers) + 1))
    with pytest.raises(CommandError):
        call_command("seed_finance")


def test_home_numbers_and_calendar(desk, other):
    invoice = desk.bill()
    desk.pay(1000)
    other.bill()
    data = desk.call("admin", "get", "dashboard").data
    assert data["fees"] == {"billed": invoice.total, "paid": 1000} and data["budget"] is None
    month = invoice.due_date.replace(day=1)
    days = {d["date"]: d for d in desk.call("cashier", "get", f"calendar?month={month}").data["days"]}
    assert days[invoice.due_date]["bills"] == 1 and days[invoice.due_date]["due"] == invoice.total - 1000
    today = {d["date"]: d for d in desk.call("cashier", "get", "calendar").data["days"]}
    assert today[desk.today]["received"] == 1000
    assert desk.call("parent", "get", "calendar", ok=False).status_code == 403


def test_unchecked_transfers_block_the_count_of_that_account(desk):
    item = desk.pay(700, account=desk.bank, reference="T1").data
    data = {"account": desk.bank.pk, "date": str(desk.today), "counted": 0}
    count = desk.call("clerk", "post", "reconciliations", data).data
    assert desk.approve("manager", "reconciliation", count["id"], ok=False).status_code == 400
    desk.call("clerk", "post", f"payments/{item['id']}/reject", {"note": "not there"})
    desk.approve("manager", "reconciliation", count["id"])


def test_late_families_are_grouped_by_how_late_they_are(desk):
    import datetime

    from apps.finance.models import Invoice

    invoice = desk.bill()
    Invoice.objects.filter(pk=invoice.pk).update(due_date=desk.today - datetime.timedelta(days=40))
    row = desk.call("cashier", "get", f"reports/outstanding?grade={desk.grade.pk}").data["rows"][0]
    assert row["d60"] == row["total"] == invoice.total and row["grade"] == {"en": "G1", "my": "G1"} and row["code"] == "S1"
    assert desk.call("cashier", "get", f"reports/outstanding?grade={desk.grade.pk + 1}").data["rows"] == []
