"""Expenses, payroll, budgets, reconciliation and period closing."""
import csv
import datetime
import io
from decimal import Decimal, InvalidOperation

from django.db.models import F, Q, Sum
from django.utils import timezone
from openpyxl import load_workbook

from apps.audit.models import audit
from apps.common.errors import fail

from . import ledger
from .billing import check_funds
from .ledger import lock, money_transaction, next_number, post, posted_lines, rounded, settings_for
from .models import (
    ZERO, Budget, Expense, FiscalPeriod, JournalEntry, JournalLine, MoneyAccount, Payment, PayrollItem, PayrollRun,
    Reconciliation, SalaryAdvance, SalaryProfile, StatementLine,
)

# ---------- Budgets and expenses ----------


def budget_usage(budget):
    """Per line: budgeted, paid, and committed (approved but not yet paid)."""
    expenses = Expense.objects.filter(school=budget.school, status__in=["approved", "paid"])
    if budget.kind == "event":
        expenses = expenses.filter(event_budget=budget)
    else:
        expenses = expenses.filter(date__range=(budget.start, budget.end))
    sums = {
        row["category"]: row
        for row in expenses.order_by().values("category").annotate(
            paid=Sum("amount", filter=Q(status="paid")), committed=Sum("amount", filter=Q(status="approved"))
        )
    }
    rows = []
    for line in budget.lines.select_related("category"):
        found = sums.get(line.category_id, {})
        paid, committed = found.get("paid") or ZERO, found.get("committed") or ZERO
        rows.append({
            "category": {"id": line.category_id, "en": line.category.name_en, "my": line.category.name_my},
            "amount": line.amount, "paid": paid, "committed": committed, "left": line.amount - paid - committed,
        })
    return rows


def is_over_budget(school, category, date, amount, event_budget=None):
    budgets = Budget.objects.filter(school=school, status="approved", lines__category=category).filter(
        Q(start__lte=date, end__gte=date) & ~Q(kind="event") | Q(pk=event_budget and event_budget.pk)
    )
    for budget in budgets.distinct():
        for row in budget_usage(budget):
            if row["category"]["id"] == category.pk and row["left"] < amount:
                return True
    return False


@money_transaction
def create_expense(school, user, **data):
    ledger.check_date(school, data["date"])
    over = is_over_budget(school, data["category"], data["date"], data["amount"], data.get("event_budget"))
    expense = Expense.objects.create(
        school=school, created_by=user, over_budget=over, number=next_number(school, "EXP", data["date"]), **data
    )
    audit(user, "submit", expense, amount=expense.amount)
    return expense


def approve_expense(expense, user):
    lines = [(expense.category.account, expense.amount, 0), (ledger.PAYABLE, 0, expense.amount)]
    post(expense.school, user, expense.date, f"{expense.number}: {expense.description}", lines, "expense", expense)


@money_transaction
def pay_expense(expense, user, account, date, reference=""):
    expense = lock(expense)
    if expense.status != Expense.APPROVED:
        fail("Only approved expenses can be paid.", "ခွင့်ပြုပြီးသော စရိတ်ကိုသာ ပေးချေနိုင်ပါတယ်။")
    if date < expense.date:
        fail("The payment date is before the expense date.", "ပေးချေရက်က စရိတ်ရက်ထက် စောနေပါတယ်။")
    check_funds(account, expense.amount, date)
    expense.voucher = next_number(expense.school, "PV", date)
    lines = [(ledger.PAYABLE, expense.amount, 0), (account.ledger, 0, expense.amount)]
    post(expense.school, user, date, f"Voucher {expense.voucher} for {expense.number}", lines, "expense_paid", expense)
    expense.status, expense.paid_from, expense.paid_on, expense.reference = Expense.PAID, account, date, reference
    expense.save()
    audit(user, "pay", expense, voucher=expense.voucher, amount=expense.amount)
    return expense


def approve_budget(budget, user):
    if budget.revises_id:
        old = lock(budget.revises)
        if old.status != Budget.APPROVED:
            fail("The budget being changed is no longer in use.", "ပြင်ဆင်မည့် ဘတ်ဂျက်ကို မသုံးတော့ပါ။")
        old.status = Budget.REPLACED
        old.save(update_fields=["status"])
        old.expenses.update(event_budget=budget)
    elif budget.kind != "event" and Budget.objects.filter(
        school=budget.school, status="approved", kind=budget.kind, start__lte=budget.end, end__gte=budget.start
    ).exists():
        fail(
            "An approved budget already covers these dates. Revise that one instead.",
            "ဒီကာလအတွက် ခွင့်ပြုပြီး ဘတ်ဂျက် ရှိပြီးသားပါ။ အဲဒါကို ပြင်ဆင်ပါ။",
        )


# ---------- Payroll ----------


def _calculate(item, step):
    monthly = item.base + item.allowance
    if item.working_days:
        item.absence_cut = min(rounded(item.base * item.unpaid_days / item.working_days, step), item.base)
    else:
        item.absence_cut = ZERO
    item.gross = monthly + item.extra - item.absence_cut
    item.net = item.gross - item.deduction - item.advance_cut


def _total(run):
    sums = run.items.aggregate(g=Sum("gross"), n=Sum("net"))
    run.gross, run.net = sums["g"] or ZERO, sums["n"] or ZERO
    run.save(update_fields=["gross", "net"])


def _advances(staff):
    return SalaryAdvance.objects.filter(staff=staff, status=SalaryAdvance.PAID, remaining__gt=0).order_by("id")


def _need_draft(run):
    run = lock(run)
    if run.status != PayrollRun.DRAFT:
        fail("This payroll can no longer be changed.", "ဒီလစာစာရင်းကို ပြင်၍ မရတော့ပါ။")
    return run


def _fill(run):
    """Bring in current salaries and approved attendance. Edited extras and notes are kept."""
    step = settings_for(run.school).rounding
    profiles = SalaryProfile.objects.filter(school=run.school, staff__is_active=True).select_related("staff")
    if not profiles:
        fail("Add staff salaries first.", "ဝန်ထမ်းလစာများကို အရင်ထည့်ပါ။")
    run.items.exclude(staff__in=[p.staff_id for p in profiles]).delete()
    for profile in profiles:
        item = run.items.filter(staff=profile.staff).first()
        if item is None:
            cut = sum((min(a.monthly, a.remaining) for a in _advances(profile.staff)), ZERO)
            item = PayrollItem(run=run, staff=profile.staff, deduction=profile.deduction, advance_cut=cut)
        item.base, item.allowance = profile.base, profile.allowance
        attendance = profile.staff.attendance.filter(month=run.month, approved=True).first()
        item.working_days = attendance and attendance.working_days
        item.unpaid_days = attendance.unpaid_leave_days if attendance else ZERO
        _calculate(item, step)
        item.save()
    _total(run)


@money_transaction
def create_payroll(school, user, month):
    month = month.replace(day=1)
    if month > timezone.localdate():
        fail("Payroll cannot be made for a future month.", "နောင်လအတွက် လစာစာရင်း မလုပ်နိုင်သေးပါ။")
    if PayrollRun.objects.filter(school=school, month=month).exclude(status="rejected").exists():
        fail("Payroll for this month already exists.", "ဒီလအတွက် လစာစာရင်း ရှိပြီးသားပါ။")
    run = PayrollRun.objects.create(school=school, created_by=user, month=month, status=PayrollRun.DRAFT)
    _fill(run)
    audit(user, "create", run)
    return run


@money_transaction
def refresh_payroll(run, user):
    run = _need_draft(run)
    _fill(run)
    return run


@money_transaction
def edit_payroll_item(item, user, **data):
    run = _need_draft(item.run)
    for name, value in data.items():
        setattr(item, name, value)
    if item.advance_cut > sum((a.remaining for a in _advances(item.staff)), ZERO):
        fail("This is more than the advance still owed.", "ကျန်ရှိသော ကြိုတင်လစာထက် များနေပါတယ်။")
    _calculate(item, settings_for(run.school).rounding)
    if item.net < 0:
        fail("The deductions are more than the salary.", "ဖြတ်တောက်ငွေက လစာထက် များနေပါတယ်။")
    item.save()
    _total(run)
    audit(user, "edit", run, staff=item.staff, **data)
    return run


@money_transaction
def submit_payroll(run, user):
    run = _need_draft(run)
    missing = [i.staff for i in run.items.select_related("staff") if not i.working_days]
    if missing:
        fail(
            "No approved attendance for: " + ", ".join(s.name_en for s in missing),
            "အတည်ပြုပြီး တက်ရောက်မှုစာရင်း မရှိသူများ - " + "၊ ".join(s.name_my for s in missing),
        )
    if run.items.filter(net__lt=0).exists():
        fail("The deductions are more than the salary.", "ဖြတ်တောက်ငွေက လစာထက် များနေပါတယ်။")
    run.status, run.submitted_by = PayrollRun.SUBMITTED, user
    run.save()
    audit(user, "submit", run, net=run.net)
    return run


@money_transaction
def pay_payroll(run, user, account, date):
    run = lock(run)
    if run.status != PayrollRun.APPROVED:
        fail("Only approved payroll can be paid.", "ခွင့်ပြုပြီးသော လစာစာရင်းကိုသာ ပေးချေနိုင်ပါတယ်။")
    if date < run.month:
        fail("The payment date is before the payroll month.", "ပေးချေရက်က လစာလထက် စောနေပါတယ်။")
    check_funds(account, run.net, date)
    recovered = deducted = ZERO
    for item in run.items.select_related("staff"):
        left = item.advance_cut
        for advance in _advances(item.staff).select_for_update():
            cut = min(left, advance.remaining)
            advance.remaining -= cut
            advance.save(update_fields=["remaining"])
            left -= cut
        if left:
            fail(f"The advance for {item.staff} changed. Make this payroll again.", f"{item.staff.name_my} ၏ ကြိုတင်လစာ ပြောင်းသွားပါပြီ။ လစာစာရင်း ပြန်လုပ်ပါ။")
        recovered += item.advance_cut
        deducted += item.deduction
    lines = [
        (ledger.SALARIES, run.gross, 0), (ledger.STAFF_ADVANCES, 0, recovered),
        (ledger.PAYROLL_DEDUCTIONS, 0, deducted), (account.ledger, 0, run.net),
    ]
    post(run.school, user, date, str(run), lines, "payroll", run)
    run.status, run.paid_from, run.paid_on = PayrollRun.PAID, account, date
    run.save()
    audit(user, "pay", run, net=run.net)
    return run


@money_transaction
def pay_advance(advance, user, account, date):
    advance = lock(advance)
    if advance.status != SalaryAdvance.APPROVED:
        fail("Only approved advances can be paid.", "ခွင့်ပြုပြီးသော ကြိုတင်လစာကိုသာ ပေးချေနိုင်ပါတယ်။")
    check_funds(account, advance.amount, date)
    lines = [(ledger.STAFF_ADVANCES, advance.amount, 0), (account.ledger, 0, advance.amount)]
    post(advance.school, user, date, f"Salary advance: {advance.staff}", lines, "advance", advance)
    advance.status, advance.paid_from, advance.paid_on, advance.remaining = "paid", account, date, advance.amount
    advance.save()
    audit(user, "pay", advance, amount=advance.amount)
    return advance


# ---------- Reconciliation ----------

HEADERS = {
    "date": ("date", "ရက်စွဲ"), "text": ("description", "details", "text", "အကြောင်းအရာ"),
    "amount": ("amount", "ပမာဏ"), "in": ("in", "credit", "deposit", "ဝင်ငွေ"), "out": ("out", "debit", "withdrawal", "ထွက်ငွေ"),
}


def _bad_file(row=None):
    if row:
        fail(f"Row {row} could not be read. Check its date and amount.", f"အတန်း {row} ကို ဖတ်၍မရပါ။ ရက်စွဲနှင့် ပမာဏကို စစ်ပါ။")
    fail(
        "Use an Excel or CSV file with the columns date, description and amount.",
        "date, description, amount ကော်လံပါသော Excel သို့မဟုတ် CSV ဖိုင်ကို သုံးပါ။",
    )


def read_table(file, limit, first=False):
    """All cells of an Excel or CSV file. `first` reads the first sheet, whatever sheet was open when it was saved."""
    if file.size > 5 * 1024 * 1024:
        fail("The file is larger than 5 MB.", "ဖိုင်က 5 MB ထက် ကြီးနေပါတယ်။")
    try:
        if file.name.lower().endswith(".xlsx"):
            book = load_workbook(file, read_only=True, data_only=True)
            sheet = book.worksheets[0] if first else book.active
            return [list(r) for r in sheet.iter_rows(values_only=True, max_row=limit, max_col=20)]
        return list(csv.reader(io.StringIO(file.read().decode("utf-8-sig"))))[:limit]
    except Exception:  # openpyxl and zipfile raise many different errors for a broken file
        fail("This file could not be read. Use an Excel (.xlsx) or CSV file up to 5 MB.", "ဒီဖိုင်ကို ဖတ်၍မရပါ။ 5 MB အတွင်းရှိ Excel (.xlsx) သို့မဟုတ် CSV ဖိုင်ကို သုံးပါ။")


def _read_rows(file):
    rows = read_table(file, 5001)
    if not rows:
        _bad_file()
    head = [str(c or "").strip().lower() for c in rows[0]]
    where = {key: next((i for i, c in enumerate(head) if c in names), None) for key, names in HEADERS.items()}
    if where["date"] is None or where["text"] is None or (where["amount"] is None and None in (where["in"], where["out"])):
        _bad_file()
    return rows[1:], where


def _number(value):
    text = str(value if value is not None else "").replace(",", "").strip()
    number = Decimal(text or 0)
    if not number.is_finite():
        raise InvalidOperation
    return number.quantize(Decimal("0.01"))


def _date(value):
    if isinstance(value, datetime.datetime):
        return value.date()
    if isinstance(value, datetime.date):
        return value
    for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.datetime.strptime(str(value).strip(), pattern).date()
        except ValueError:
            pass
    raise ValueError


@money_transaction
def import_statement(account, user, file):
    rows, where = _read_rows(file)
    seen, added, total = {}, 0, 0
    for index, row in enumerate(rows, start=2):
        if not any(c not in (None, "") for c in row):
            continue
        try:
            date = _date(row[where["date"]])
            text = str(row[where["text"]] or "").strip()[:250] or "-"
            if where["amount"] is not None:
                amount = _number(row[where["amount"]])
            else:
                amount = abs(_number(row[where["in"]])) - abs(_number(row[where["out"]]))
        except (ValueError, InvalidOperation, IndexError):
            _bad_file(index)
        if not amount or abs(amount) >= Decimal(10) ** 12:
            _bad_file(index)
        key = (date, text, amount)
        seen[key] = seen.get(key, 0) + 1
        _, created = StatementLine.objects.get_or_create(
            account=account, date=date, text=text, amount=amount, occurrence=seen[key],
            defaults={"school": account.school, "created_by": user},
        )
        added += created
        total += 1
    matched = auto_match(account)
    audit(user, "import", account, lines=added)
    return {"added": added, "repeated": total - added, "matched": matched}


def candidates(line):
    """Posted ledger lines of the same amount within three days that are not matched yet."""
    side = {"debit": line.amount} if line.amount > 0 else {"credit": -line.amount}
    days = datetime.timedelta(days=3)
    return JournalLine.objects.filter(
        account=line.account.ledger, entry__status="posted", statement_line=None,
        entry__date__range=(line.date - days, line.date + days), **side,
    ).select_related("entry")


def auto_match(account):
    """Only matches when there is exactly one possible entry. Anything unclear is left for a person."""
    count = 0
    for line in StatementLine.objects.filter(account=account, match=None).select_related("account"):
        found = list(candidates(line)[:2])
        if len(found) == 1:
            line.match = found[0]
            line.save(update_fields=["match"])
            count += 1
    return count


def match_line(line, journal_line_id):
    if journal_line_id is None:
        line.match = None
    else:
        line.match = candidates(line).filter(pk=journal_line_id).first()
        if line.match is None:
            fail("This entry does not fit the statement line.", "ဒီစာရင်းသွင်းချက်က ဘဏ်စာရင်းနဲ့ မကိုက်ညီပါ။")
    line.save(update_fields=["match"])
    return line


@money_transaction
def create_reconciliation(school, user, account, date, counted, note=""):
    ledger.check_register(school, [account.ledger_id], date)
    if date > timezone.localdate():
        fail("The date cannot be in the future.", "အနာဂတ်ရက်စွဲ မဖြစ်ရပါ။")
    if account.reconciliations.filter(status="submitted").exists():
        fail("A closing for this account is already waiting for approval.", "ဒီငွေစာရင်း ပိတ်ရန် တောင်းဆိုချက် စောင့်ဆိုင်းနေဆဲပါ။")
    expected = ledger.ledger_balance(account.ledger, date)
    if counted != expected and not note:
        fail(
            f"The difference is {counted - expected:,.0f} Ks. Write the reason.",
            f"{counted - expected:,.0f} ကျပ် ကွာနေပါတယ်။ အကြောင်းရင်း ရေးပါ။",
        )
    item = Reconciliation.objects.create(
        school=school, created_by=user, account=account, date=date, counted=counted, expected=expected,
        difference=counted - expected, note=note,
    )
    audit(user, "submit", item, difference=item.difference)
    return item


def approve_reconciliation(item, user):
    account = lock(item.account)
    if Payment.objects.filter(account=account, status="pending", date__lte=item.date).exists():
        fail("Check the waiting transfers for this account first.", "ဒီငွေစာရင်းရဲ့ မစစ်ရသေးသော ငွေလွှဲများကို အရင်စစ်ပါ။")
    if ledger.ledger_balance(account.ledger, item.date) != item.expected:
        fail(
            "New entries were posted after this count. Reject it and count again.",
            "ဒီရေတွက်မှုပြီးနောက် စာရင်းအသစ်များ ဝင်ထားပါတယ်။ ပယ်ချပြီး ပြန်ရေတွက်ပါ။",
        )
    if item.difference and account.kind == MoneyAccount.CASH:
        # The books follow the counted cash. Bank differences stay open until their own entries are made.
        lines = [(account.ledger, item.difference, 0), (ledger.CASH_OVER_SHORT, 0, item.difference)]
        post(item.school, user, item.date, f"Cash count {item.date}: {item.note}", lines, "reconciliation", item)


# ---------- Periods ----------


def closing_blocks(period):
    """Everything that still has to be done before a period can close, in both languages."""
    school, end = period.school, period.end
    blocks = []
    if end >= timezone.localdate():
        blocks.append({"en": "The period has not ended yet.", "my": "ကာလ မကုန်သေးပါ။"})
    if FiscalPeriod.objects.filter(school=school, start__lt=period.start, status="open").exists():
        blocks.append({"en": "Close the earlier periods first.", "my": "အရင်ကာလများကို အရင်ပိတ်ပါ။"})
    waiting = (
        Payment.objects.filter(school=school, status="pending", date__lte=end).count()
        + Expense.objects.filter(school=school, status="submitted", date__lte=end).count()
        + JournalEntry.objects.filter(school=school, status="submitted", date__lte=end).count()
    )
    if waiting:
        blocks.append({
            "en": f"{waiting} payments, expenses or journals are still waiting for a decision.",
            "my": f"ဆုံးဖြတ်ချက်စောင့်နေသော ငွေပေးချေမှု၊ စရိတ် သို့မဟုတ် စာရင်း {waiting} ခု ရှိနေပါတယ်။",
        })
    for account in MoneyAccount.objects.filter(school=school):
        used = posted_lines(school, end=end).filter(account=account.ledger).exists()
        if used and not account.reconciliations.filter(status="approved", date__gte=end).exists():
            blocks.append({
                "en": f"Reconcile {account.name_en} up to {end}.", "my": f"{account.name_my} ကို {end} အထိ စာရင်းညှိပါ။",
            })
    return blocks


@money_transaction
def close_period(period, user):
    period = lock(period)
    if period.status == "closed":
        fail("This period is already closed.", "ဒီကာလကို ပိတ်ပြီးသားပါ။")
    blocks = closing_blocks(period)
    if blocks:
        fail(" ".join(b["en"] for b in blocks), " ".join(b["my"] for b in blocks))
    if period.is_year_end:
        # Move the year's income and expense into the accumulated surplus. Other balances carry forward as they are.
        sums = posted_lines(period.school, end=period.end).filter(account__type__in=["income", "expense"])
        lines, result = [], ZERO
        from .models import Account

        for row in sums.order_by().values("account").annotate(net=Sum(F("debit") - F("credit"))):
            if row["net"]:
                lines.append((Account.objects.get(pk=row["account"]), 0, row["net"]))
                result += row["net"]
        if lines:
            lines.append((ledger.SURPLUS, result, 0))
            post(period.school, user, period.end, f"Year closing {period.end}", lines, "closing", period)
    period.status, period.closed_by, period.closed_at = "closed", user, timezone.now()
    period.save()
    audit(user, "close", period)
    return period


@money_transaction
def add_fiscal_year(school, user, start):
    """Twelve monthly periods from the first day of the chosen month; the last one closes the year."""
    start = start.replace(day=1)
    months = [datetime.date(start.year + (start.month - 1 + i) // 12, (start.month - 1 + i) % 12 + 1, 1) for i in range(13)]
    if FiscalPeriod.objects.filter(school=school, start__lt=months[12], end__gte=start).exists():
        fail("Some of these months already exist.", "ဒီလများထဲက အချို့ ရှိပြီးသားပါ။")
    last = FiscalPeriod.objects.filter(school=school).order_by("-end").first()
    if last and last.end + datetime.timedelta(days=1) != start:
        fail(
            f"The next fiscal year must start on {last.end + datetime.timedelta(days=1)}.",
            f"နောက်ဘဏ္ဍာရေးနှစ်က {last.end + datetime.timedelta(days=1)} မှာ စရပါမည်။",
        )
    for i in range(12):
        FiscalPeriod.objects.create(
            school=school, created_by=user, start=months[i], end=months[i + 1] - datetime.timedelta(days=1), is_year_end=i == 11
        )
