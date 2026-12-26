import io
from decimal import Decimal

from openpyxl import load_workbook

from apps.finance import ledger, operations
from apps.finance.models import Account, ExpenseCategory, FiscalPeriod, JournalEntry, JournalLine, StatementLine

from .conftest import PNG


def fund(desk, amount=2000000):
    lines = [(desk.bank.ledger, amount, 0), (Account.objects.get(school=desk.school, code="3000"), 0, amount)]
    entry = ledger.draft_manual(desk.school, desk.users["accountant"], desk.today, "Opening", lines)
    desk.approve("manager", "journal", entry.pk)


def spend(desk, amount, role="accountant", ok=True, content=PNG, name="bill.png", **extra):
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
    budget = desk.call("accountant", "post", "budgets", data).data
    assert desk.approve("manager", "budget", budget["id"], ok=False).status_code == 400
    desk.approve("admin", "budget", budget["id"])
    small, big = spend(desk, 40000).data, spend(desk, 60000).data
    assert not small["over_budget"] and big["over_budget"]
    desk.approve("manager", "expense", small["id"])
    assert desk.approve("manager", "expense", big["id"], ok=False).status_code == 400
    desk.approve("admin", "expense", big["id"])
    usage = desk.call("accountant", "get", f"budgets/{budget['id']}").data["usage"][0]
    assert usage["committed"] == 100000 and usage["left"] == -50000

    revised = desk.call("accountant", "post", "budgets", {**data, "revises": budget["id"], "lines": [{"category": category.pk, "amount": 200000}]}).data
    desk.approve("admin", "budget", revised["id"])
    assert desk.call("accountant", "get", f"budgets/{budget['id']}").data["status"] == "replaced"


def test_payroll_with_unpaid_leave_and_advance(desk):
    fund(desk)
    person = desk.staff(unpaid=2)
    data = {"staff": person.pk, "amount": 100000, "monthly": 40000, "reason": "x"}
    advance = desk.call("accountant", "post", "advances", data).data
    desk.approve("manager", "advance", advance["id"])
    payout = {"account": desk.bank.pk, "date": str(desk.today)}
    desk.call("accountant", "post", f"advances/{advance['id']}/pay", payout)
    run = desk.call("accountant", "post", "payroll", {"month": str(desk.today)}).data
    item = run["items"][0]
    # 300,000 + 30,000 - 2/20 of base = 300,000 gross; less 6,000 and 40,000.
    assert Decimal(item["gross"]) == 300000 and Decimal(item["net"]) == 254000
    run = desk.call("accountant", "patch", f"payroll/{run['id']}/items/{item['id']}", {"extra": 10000}).data
    assert Decimal(run["net"]) == 264000
    desk.call("accountant", "post", f"payroll/{run['id']}/submit")
    assert desk.call("accountant", "patch", f"payroll/{run['id']}/items/{item['id']}", {"extra": 1}, ok=False).status_code == 400
    assert desk.approve("manager", "payroll", run["id"], ok=False).status_code == 400
    desk.approve("admin", "payroll", run["id"])
    desk.call("accountant", "post", f"payroll/{run['id']}/pay", payout)
    assert desk.balance("5000") == 310000 and desk.balance("1200") == 60000 and desk.balance("2200") == -6000
    assert desk.call("accountant", "post", "payroll", {"month": str(desk.today)}, ok=False).status_code == 400


def test_payroll_waits_for_approved_attendance(desk):
    person = desk.staff()
    person.attendance.update(approved=False)
    run = desk.call("accountant", "post", "payroll", {"month": str(desk.today)}).data
    assert desk.call("accountant", "post", f"payroll/{run['id']}/submit", ok=False).status_code == 400
    person.attendance.update(approved=True)
    desk.call("accountant", "post", f"payroll/{run['id']}/refresh")
    desk.call("accountant", "post", f"payroll/{run['id']}/submit")


def test_cash_count_posts_the_difference_and_closes_the_drawer(desk):
    desk.pay(10000)
    data = {"account": desk.cash.pk, "date": str(desk.today), "counted": 9500}
    assert desk.call("cashier", "post", "reconciliations", data, ok=False).status_code == 400  # needs a reason
    item = desk.call("cashier", "post", "reconciliations", {**data, "note": "short change"}).data
    desk.approve("manager", "reconciliation", item["id"])
    assert desk.balance("1000") == 9500 and desk.balance("5900") == 500
    assert desk.pay(100, ok=False).status_code == 400  # drawer is closed for today


def test_changed_books_after_a_count_are_noticed(desk):
    desk.pay(10000)
    item = desk.call("cashier", "post", "reconciliations", {"account": desk.cash.pk, "date": str(desk.today), "counted": 10000}).data
    desk.pay(500)
    assert desk.approve("manager", "reconciliation", item["id"], ok=False).status_code == 400


def test_statement_import_matches_and_ignores_repeats(desk):
    from django.core.files.uploadedfile import SimpleUploadedFile

    fund(desk)
    payment = desk.pay(7000, account=desk.bank, reference="A1").data
    desk.call("accountant", "post", f"payments/{payment['id']}/verify")
    text = f"Date,Description,Amount\n{desk.today},Transfer A1,\"7,000\"\n{desk.today},Bank fee,-300\n"
    upload = lambda t: desk.call(  # noqa: E731
        "accountant", "post", "statement/upload", {"account": desk.bank.pk, "file": SimpleUploadedFile("s.csv", t.encode())}, form=True, ok=False
    )
    assert upload(text).data == {"added": 2, "repeated": 0, "matched": 1}
    assert upload(text).data == {"added": 0, "repeated": 2, "matched": 0}
    assert upload("a,b\n1,2\n").status_code == 400
    assert upload(f"Date,Description,Amount\n{desk.today},x,NaN\n").status_code == 400
    assert StatementLine.objects.count() == 2


def test_manual_journal_needs_balance_and_a_second_person(desk):
    income = Account.objects.get(school=desk.school, code="4040")
    line = lambda account, debit, credit: {"account": account.pk, "debit": debit, "credit": credit}  # noqa: E731
    data = {"date": str(desk.today), "memo": "Donation", "lines": [line(desk.bank.ledger, 500, 0), line(income, 0, 400)]}
    assert desk.call("accountant", "post", "journals", data, ok=False).status_code == 400
    data["lines"][1]["credit"] = 500
    entry = desk.call("accountant", "post", "journals", data).data
    assert desk.balance("4040") == 0
    desk.approve("manager", "journal", entry["id"])
    assert desk.balance("4040") == -500
    desk.call("manager", "post", f"journals/{entry['id']}/reverse")
    assert desk.balance("4040") == 0
    assert desk.call("manager", "post", f"journals/{entry['id']}/reverse", ok=False).status_code == 400


def test_closed_period_blocks_posting_and_year_end_moves_the_surplus(desk):
    fund(desk)
    desk.bill()
    FiscalPeriod.objects.filter(school=desk.school, end__gte=desk.today).delete()
    FiscalPeriod.objects.filter(school=desk.school).update(status="closed")
    period = FiscalPeriod.objects.create(school=desk.school, start=desk.today.replace(day=1), end=desk.today, is_year_end=True)
    blocks = operations.closing_blocks(period)
    assert any("not ended" in b["en"] for b in blocks) and any("Reconcile Bank" in b["en"] for b in blocks)
    desk.approve("manager", "reconciliation", desk.call(
        "accountant", "post", "reconciliations", {"account": desk.bank.pk, "date": str(desk.today), "counted": 2000000}).data["id"])
    # Only the calendar still blocks; pretend the last day has passed.
    from unittest import mock

    import datetime
    with mock.patch.object(operations.timezone, "localdate", return_value=desk.today + datetime.timedelta(days=1)):
        desk.call("manager", "post", f"periods/{period.pk}/close")
    assert desk.balance("4000") == 0 and desk.balance("3100") == -53330
    assert desk.pay(100, ok=False).status_code == 400
    income = desk.call("manager", "get", "reports/income").data
    assert income["summary"]["amount"] == 53330  # the closing entry is not income


def test_excel_report_keeps_text_as_text(desk):
    desk.bill()
    type(desk.student).objects.filter(pk=desk.student.pk).update(name_my="=1+1")
    response = desk.call("accountant", "get", "reports/outstanding?file=xlsx&lang=my")
    sheet = load_workbook(io.BytesIO(response.content)).active
    assert sheet["B6"].value == "=1+1" and sheet["B6"].data_type != "f"


def test_demo_data_books_agree(db, settings):
    """The whole demo year goes through the services, so the ledger must agree with every sub-ledger."""
    from django.core.management import call_command
    from django.db.models import Sum

    from apps.finance.models import Expense, Invoice, Payment, SalaryAdvance

    settings.DEBUG = True
    call_command("seed_demo")
    total = lambda qs, field: qs.aggregate(s=Sum(field))["s"] or 0  # noqa: E731
    sums = JournalLine.objects.filter(entry__status="posted").aggregate(d=Sum("debit"), c=Sum("credit"))
    assert sums["d"] == sums["c"]
    book = lambda code: ledger.ledger_balance(Account.objects.get(code=code))  # noqa: E731
    assert book("1100") == total(Invoice.objects, "balance")
    assert -book("2100") == total(Payment.objects.filter(status="posted"), "unallocated")
    assert -book("2000") == total(Expense.objects.filter(status="approved"), "amount")
    assert book("1200") == total(SalaryAdvance.objects, "remaining")
    numbers = sorted(int(n.split("-")[-1]) for n in JournalEntry.objects.exclude(number="").values_list("number", flat=True))
    assert numbers == list(range(1, len(numbers) + 1))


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
