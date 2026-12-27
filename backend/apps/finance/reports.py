"""Reports read posted records only. Columns carry both languages so the screen and Excel always agree."""
import datetime
import io
from decimal import Decimal

from django.db.models import F, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from .ledger import ledger_balance, posted_lines
from .models import ZERO, Budget, Expense, MoneyAccount, letterhead
from .operations import budget_usage


def col(key, en, my, kind="money"):
    return {"key": key, "en": en, "my": my, "type": kind}


def name(obj):
    return {"en": obj.name_en, "my": obj.name_my}


def _report(title, columns, rows, total=True):
    totals = {}
    if total:
        for c in columns:
            if c["type"] == "money":
                totals[c["key"]] = sum((r[c["key"]] or ZERO for r in rows), ZERO)
    return {"title": {"en": title[0], "my": title[1]}, "columns": columns, "rows": rows, "totals": totals}


def income(school, f):
    lines = posted_lines(school, f["start"], f["end"]).filter(account__type__in=["income", "expense"]).exclude(entry__source_type="closing")
    rows, surplus = [], ZERO
    found = lines.order_by().values("account__type", "account__code", "account__name_en", "account__name_my")
    found = sorted(found.annotate(net=Sum(F("credit") - F("debit"))), key=lambda r: r["account__code"])
    for row in found:
        is_income = row["account__type"] == "income"
        rows.append({
            "code": row["account__code"], "account": {"en": row["account__name_en"], "my": row["account__name_my"]},
            "income": row["net"] if is_income else None, "expense": None if is_income else -row["net"],
        })
        surplus += row["net"]
    columns = [
        col("code", "Code", "ကုဒ်", "text"), col("account", "Account", "ခေါင်းစဉ်", "name"),
        col("income", "Income", "ဝင်ငွေ"), col("expense", "Expense", "စရိတ်"),
    ]
    result = _report(("Income and expense", "ဝင်ငွေနှင့် စရိတ်"), columns, rows)
    result["summary"] = {"en": "Surplus for these dates", "my": "ဤကာလ ပိုငွေ", "amount": surplus}
    return result


def cash_flow(school, f):
    before = f["start"] - datetime.timedelta(days=1)
    rows = []
    for account in MoneyAccount.objects.filter(school=school).select_related("ledger"):
        moved = posted_lines(school, f["start"], f["end"]).filter(account=account.ledger).aggregate(d=Sum("debit"), c=Sum("credit"))
        opening, into, out = ledger_balance(account.ledger, before), moved["d"] or ZERO, moved["c"] or ZERO
        rows.append({"account": name(account), "opening": opening, "into": into, "out": out, "closing": opening + into - out})
    columns = [
        col("account", "Account", "ငွေစာရင်း", "name"), col("opening", "Opening", "အဖွင့်"), col("into", "Money in", "ဝင်ငွေ"),
        col("out", "Money out", "ထွက်ငွေ"), col("closing", "Closing", "အပိတ်"),
    ]
    return _report(("Cash flow", "ငွေစီးဆင်းမှု"), columns, rows)


def trial_balance(school, f):
    lines = posted_lines(school, end=f["end"]).order_by()
    found = lines.values("account__code", "account__name_en", "account__name_my").annotate(net=Sum(F("debit") - F("credit")))
    rows = [
        {
            "code": r["account__code"], "account": {"en": r["account__name_en"], "my": r["account__name_my"]},
            "debit": max(r["net"], ZERO) or None, "credit": max(-r["net"], ZERO) or None,
        }
        for r in sorted(found, key=lambda r: r["account__code"]) if r["net"]
    ]
    columns = [
        col("code", "Code", "ကုဒ်", "text"), col("account", "Account", "ခေါင်းစဉ်", "name"),
        col("debit", "Debit", "ဒက်ဘစ်"), col("credit", "Credit", "ခရက်ဒစ်"),
    ]
    return _report(("Trial balance", "အစမ်းလက်ကျန်စာရင်း"), columns, rows)


def budget_variance(school, f):
    rows = []
    for budget in Budget.objects.filter(school=school, status="approved", start__lte=f["end"], end__gte=f["start"]):
        for line in budget_usage(budget):
            rows.append({"budget": name(budget), **line})
    columns = [
        col("budget", "Budget", "ဘတ်ဂျက်", "name"), col("category", "Category", "အမျိုးအစား", "name"), col("amount", "Budgeted", "လျာထားငွေ"),
        col("paid", "Paid", "ပေးပြီး"), col("committed", "Approved, not paid", "ခွင့်ပြုပြီး မပေးရသေး"), col("left", "Left", "ကျန်ငွေ"),
    ]
    return _report(("Budget and actual", "ဘတ်ဂျက်နှင့် အမှန်သုံးငွေ"), columns, rows)


REPORTS = {"income": income, "cash-flow": cash_flow, "trial-balance": trial_balance, "budget": budget_variance}


def to_excel(report, school, lang, period):
    book = Workbook()
    sheet = book.active
    sheet.title = "Report"

    def put(row, column, value, **style):
        cell = sheet.cell(row, column)
        if isinstance(value, Decimal):
            cell.value, cell.number_format = value, "#,##0"
        elif isinstance(value, (datetime.date, int)) or value is None:
            cell.value = value
        else:
            # Always text, so a name that begins with "=" is never run as a formula.
            cell.value, cell.data_type = str(value), "s"
        for key, item in style.items():
            setattr(cell, key, item)

    put(1, 1, letterhead(school)["name"][lang], font=Font(bold=True, size=14))
    put(2, 1, report["title"][lang], font=Font(bold=True, size=12))
    put(3, 1, period)
    columns = report["columns"]
    for i, c in enumerate(columns, 1):
        put(5, i, c[lang], font=Font(bold=True, color="FFFFFF"), fill=PatternFill("solid", fgColor="35693A"))
        sheet.column_dimensions[get_column_letter(i)].width = 28 if c["type"] == "name" else 18
    line = 6
    for row in report["rows"]:
        for i, c in enumerate(columns, 1):
            value = row[c["key"]]
            put(line, i, value[lang] if isinstance(value, dict) else value)
        line += 1
    if report["totals"]:
        put(line, 1, "Total" if lang == "en" else "စုစုပေါင်း", font=Font(bold=True))
        for i, c in enumerate(columns, 1):
            if c["key"] in report["totals"]:
                put(line, i, report["totals"][c["key"]], font=Font(bold=True))
        line += 1
    if report.get("summary"):
        put(line, 1, report["summary"][lang], font=Font(bold=True))
        put(line, len(columns), report["summary"]["amount"], font=Font(bold=True))
    sheet.freeze_panes = "A6"
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def dashboard(school):
    today = timezone.localdate()
    month = today.replace(day=1)
    start = month
    for _ in range(5):
        start = (start - datetime.timedelta(days=1)).replace(day=1)
    trend = {}
    day = start
    while day <= month:
        trend[day] = {"month": day, "income": ZERO, "spent": ZERO}
        day = (day + datetime.timedelta(days=32)).replace(day=1)
    moved = posted_lines(school, start).filter(account__type__in=["income", "expense"]).exclude(entry__source_type="closing")
    for row in moved.order_by().annotate(m=TruncMonth("entry__date")).values("m", "account__type").annotate(s=Sum(F("debit") - F("credit"))):
        if row["account__type"] == "income":
            trend[row["m"]]["income"] = -row["s"]
        else:
            trend[row["m"]]["spent"] = row["s"]
    accounts = [
        {**name(a), "kind": a.kind, "balance": ledger_balance(a.ledger)}
        for a in MoneyAccount.objects.filter(school=school, is_active=True).select_related("ledger", "school")
    ]
    over = []
    budgets = list(Budget.objects.filter(school=school, status="approved", start__lte=today, end__gte=today))
    # Budgets of a term or an event cover costs that are in the budget of the year too, so only one kind is added up.
    main = "annual" if any(b.kind == "annual" for b in budgets) else "term"
    planned = used = ZERO
    for budget in budgets:
        for line in budget_usage(budget):
            if budget.kind == main:
                planned, used = planned + line["amount"], used + line["paid"] + line["committed"]
            if line["left"] < 0:
                over.append({"budget": name(budget), "category": line["category"], "over": -line["left"]})
    return {
        "today": today, "spent": trend[month]["spent"], "money": sum((a["balance"] for a in accounts), ZERO), "accounts": accounts,
        "trend": list(trend.values()), "to_pay": Expense.objects.filter(school=school, status="approved").count(), "over_budget": over,
        "budget": {"planned": planned, "used": used} if planned else None,
    }
