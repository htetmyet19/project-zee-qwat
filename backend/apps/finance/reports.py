"""Reports read posted records only. Columns carry both languages so the screen and Excel always agree."""
import datetime
import io
from decimal import Decimal

from django.db.models import Count, F, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from .ledger import ledger_balance, posted_lines
from .models import ZERO, Budget, Expense, Invoice, MoneyAccount, Payment, PayrollRun, letterhead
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


def collections(school, f):
    payments = Payment.objects.filter(school=school, status="posted", date__range=(f["start"], f["end"]))
    payments = _by_student(payments, f)
    days = {}
    # One column for each way of paying, so KBZPay and AYA Pay can each be compared with their own app.
    accounts = MoneyAccount.objects.filter(school=school, pk__in=payments.order_by().values("account"))
    keys = {a.pk: f"account_{a.pk}" for a in accounts}
    for row in payments.order_by().values("date", "account").annotate(s=Sum("amount")):
        day = days.setdefault(row["date"], {"date": row["date"], **dict.fromkeys(keys.values(), ZERO), "total": ZERO})
        day[keys[row["account"]]] = row["s"]
        day["total"] += row["s"]
    rows = [d for _, d in sorted(days.items(), reverse=True)]
    columns = [
        col("date", "Date", "ရက်စွဲ", "date"), *(col(keys[a.pk], a.name_en, a.name_my) for a in accounts), col("total", "Total", "စုစုပေါင်း"),
    ]
    return _report(("Daily collections", "နေ့စဉ်ကောက်ခံငွေ"), columns, rows)


def _by_student(queryset, f):
    for key in ("branch", "grade"):
        if f.get(key):
            queryset = queryset.filter(**{f"student__{key}": f[key]})
    return queryset


def aging(school, f):
    today = timezone.localdate()
    invoices = _by_student(Invoice.objects.filter(school=school, balance__gt=0), f).select_related("student__grade", "student__guardian")
    students = {}
    for invoice in invoices:
        s = invoice.student
        row = students.setdefault(s.pk, {
            "id": s.pk, "code": s.code, "student": name(s), "grade": name(s.grade), "phone": s.guardian.phone,
            "current": ZERO, "d30": ZERO, "d60": ZERO, "d90": ZERO, "more": ZERO, "total": ZERO,
        })
        late = (today - invoice.due_date).days
        bucket = "current" if late <= 0 else "d30" if late <= 30 else "d60" if late <= 60 else "d90" if late <= 90 else "more"
        row[bucket] += invoice.balance
        row["total"] += invoice.balance
    columns = [
        col("code", "ID", "အမှတ်", "text"), col("student", "Student", "ကျောင်းသား", "name"), col("grade", "Grade", "အတန်း", "name"),
        col("phone", "Guardian phone", "အုပ်ထိန်းသူဖုန်း", "text"), col("current", "Not due yet", "ရက်မစေ့သေး"),
        col("d30", "1–30 days late", "၁–၃၀ ရက် နောက်ကျ"), col("d60", "31–60 days", "၃၁–၆၀ ရက်"),
        col("d90", "61–90 days", "၆၁–၉၀ ရက်"), col("more", "Over 90 days", "ရက် ၉၀ ကျော်"), col("total", "Total", "စုစုပေါင်း"),
    ]
    rows = sorted(students.values(), key=lambda r: -r["total"])
    return _report(("Outstanding fees by age", "ကြွေးကျန် သက်တမ်းအလိုက်"), columns, rows)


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


def payroll(school, f):
    runs = PayrollRun.objects.filter(school=school, status="paid", month__range=(f["start"].replace(day=1), f["end"]))
    rows = []
    for run in runs.prefetch_related("items"):
        items = list(run.items.all())
        rows.append({
            "month": run.month, "staff": len(items), "gross": run.gross, "deduction": sum((i.deduction for i in items), ZERO),
            "advance": sum((i.advance_cut for i in items), ZERO), "net": run.net,
        })
    columns = [
        col("month", "Month", "လ", "month"), col("staff", "Staff", "ဝန်ထမ်းဦးရေ", "number"), col("gross", "Gross salary", "စုစုပေါင်းလစာ"),
        col("deduction", "Deductions", "ဖြတ်တောက်ငွေ"), col("advance", "Advance recovered", "ကြိုတင်လစာ ပြန်ဖြတ်"), col("net", "Net paid", "လက်ခံရရှိငွေ"),
    ]
    return _report(("Payroll summary", "လစာအနှစ်ချုပ်"), columns, rows)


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


REPORTS = {
    "collections": collections, "outstanding": aging, "income": income, "payroll": payroll,
    "cash-flow": cash_flow, "trial-balance": trial_balance, "budget": budget_variance,
}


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
    posted = Payment.objects.filter(school=school, status="posted")
    trend = {}
    day = start
    while day <= month:
        trend[day] = {"month": day, "collected": ZERO, "spent": ZERO}
        day = (day + datetime.timedelta(days=32)).replace(day=1)
    for row in posted.filter(date__gte=start).order_by().annotate(m=TruncMonth("date")).values("m").annotate(s=Sum("amount")):
        trend[row["m"]]["collected"] = row["s"]
    costs = posted_lines(school, start).filter(account__type="expense").exclude(entry__source_type="closing")
    for row in costs.order_by().annotate(m=TruncMonth("entry__date")).values("m").annotate(s=Sum(F("debit") - F("credit"))):
        trend[row["m"]]["spent"] = row["s"]
    open_invoices = Invoice.objects.filter(school=school, balance__gt=0)
    owed = open_invoices.aggregate(all=Sum("balance"), late=Sum("balance", filter=Q(due_date__lt=today)))
    bills = Invoice.objects.filter(school=school).aggregate(t=Sum("total"), c=Sum("credited"), p=Sum("paid"))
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
        "today": today, "collected": trend[month]["collected"], "spent": trend[month]["spent"],
        "outstanding": owed["all"] or ZERO, "overdue": owed["late"] or ZERO,
        "overdue_count": open_invoices.filter(due_date__lt=today).values("student").distinct().count(),
        "money": sum((a["balance"] for a in accounts), ZERO), "accounts": accounts, "trend": list(trend.values()),
        "to_verify": Payment.objects.filter(school=school, status="pending").count(),
        "to_pay": Expense.objects.filter(school=school, status="approved").count(), "over_budget": over,
        "fees": {"billed": (bills["t"] or ZERO) - (bills["c"] or ZERO), "paid": bills["p"] or ZERO},
        "budget": {"planned": planned, "used": used} if planned else None,
    }


def calendar(school, month):
    """Per day of one month: unpaid bills that are due, and money received. Also the next day when bills are due."""
    first = month.replace(day=1)
    after = (first + datetime.timedelta(days=32)).replace(day=1)
    unpaid = Invoice.objects.filter(school=school, balance__gt=0).order_by("due_date")
    due = unpaid.values("due_date").annotate(bills=Count("id"), due=Sum("balance"))
    days = {}
    for row in due.filter(due_date__gte=first, due_date__lt=after):
        days[row["due_date"]] = {"date": row["due_date"], "bills": row["bills"], "due": row["due"], "received": ZERO}
    paid = Payment.objects.filter(school=school, status="posted", date__gte=first, date__lt=after)
    for row in paid.order_by().values("date").annotate(s=Sum("amount")):
        days.setdefault(row["date"], {"date": row["date"], "bills": 0, "due": ZERO})["received"] = row["s"]
    coming = due.filter(due_date__gte=timezone.localdate()).first()
    return {"days": [days[d] for d in sorted(days)], "next": coming and {"date": coming["due_date"], "bills": coming["bills"], "due": coming["due"]}}
