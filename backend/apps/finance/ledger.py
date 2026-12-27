"""Double-entry core. Every posted amount in the module goes through post()."""
import functools
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from apps.finance.errors import fail
from apps.schools.models import School

from .history import audit
from .models import (
    ZERO, Account, ExpenseCategory, FeeCategory, FinanceSettings, FiscalPeriod, JournalEntry, JournalLine, MoneyAccount,
    Reconciliation, Sequence,
)

RECEIVABLE, STAFF_ADVANCES = "1100", "1200"
PAYABLE, STUDENT_CREDIT, REFUNDS_PAYABLE, PAYROLL_DEDUCTIONS = "2000", "2100", "2110", "2200"
OPENING, SURPLUS = "3000", "3100"
LATE_INCOME, DISCOUNTS = "4100", "4900"
SALARIES, CASH_OVER_SHORT = "5000", "5900"

CHART = [
    (RECEIVABLE, "Student fees receivable", "ကျောင်းသားများထံမှ ရရန်ရှိ", "asset"),
    (STAFF_ADVANCES, "Staff salary advances", "ဝန်ထမ်းကြိုတင်လစာ ရရန်ရှိ", "asset"),
    (PAYABLE, "Supplier bills payable", "ပေးရန်ရှိ ငွေတောင်းခံလွှာများ", "liability"),
    (STUDENT_CREDIT, "Advance payments from students", "ကျောင်းသားများ၏ ကြိုတင်ပေးငွေ", "liability"),
    (REFUNDS_PAYABLE, "Refunds payable", "ပြန်အမ်းရန်ရှိငွေ", "liability"),
    (PAYROLL_DEDUCTIONS, "Payroll deductions payable", "လစာဖြတ်တောက်ငွေ ပေးရန်ရှိ", "liability"),
    (OPENING, "Opening balances", "အဖွင့်လက်ကျန်", "equity"),
    (SURPLUS, "Accumulated surplus", "စုဆောင်းပိုငွေ", "equity"),
    ("4000", "Tuition income", "ကျောင်းလခဝင်ငွေ", "income"),
    ("4010", "Admission income", "ဝင်ခွင့်ကြေးဝင်ငွေ", "income"),
    ("4020", "Hostel income", "အဆောင်ကြေးဝင်ငွေ", "income"),
    ("4030", "Transport income", "ကျောင်းကားကြေးဝင်ငွေ", "income"),
    ("4040", "Other fee income", "အခြားကြေးဝင်ငွေ", "income"),
    (LATE_INCOME, "Late fee income", "နောက်ကျကြေးဝင်ငွေ", "income"),
    (DISCOUNTS, "Discounts and credit notes", "လျှော့ငွေနှင့် ခရက်ဒစ်နုတ်", "income"),
    (SALARIES, "Salaries", "လစာစရိတ်", "expense"),
    ("5010", "Electricity and water", "လျှပ်စစ်နှင့် ရေစရိတ်", "expense"),
    ("5020", "Teaching supplies", "သင်ထောက်ကူပစ္စည်းစရိတ်", "expense"),
    ("5030", "Repairs and maintenance", "ပြုပြင်ထိန်းသိမ်းစရိတ်", "expense"),
    ("5040", "School events", "ကျောင်းပွဲစရိတ်", "expense"),
    ("5050", "Office and other costs", "ရုံးသုံးနှင့် အခြားစရိတ်", "expense"),
    (CASH_OVER_SHORT, "Cash over or short", "ငွေသားပို/လို", "expense"),
]
FEE_CATEGORIES = [
    ("admission", "Admission fee", "ဝင်ခွင့်ကြေး", "4010", True, False),
    ("tuition", "Tuition fee", "ကျောင်းလခ", "4000", False, False),
    ("hostel", "Hostel fee", "အဆောင်ကြေး", "4020", False, True),
    ("transport", "Transport fee", "ကျောင်းကားကြေး", "4030", False, True),
    ("other", "Books and activities", "စာအုပ်နှင့် လှုပ်ရှားမှုကြေး", "4040", True, False),
]


@transaction.atomic
def setup_school(school, effective_from):
    """Create the chart of accounts, categories, a cash drawer and first settings for a new school."""
    accounts = {
        code: Account.objects.get_or_create(school=school, code=code, defaults=dict(name_en=en, name_my=my, type=kind))[0]
        for code, en, my, kind in CHART
    }
    if not MoneyAccount.objects.filter(school=school).exists():
        add_money_account(school, None, name_en="Cash office", name_my="ငွေသားကောင်တာ", kind="cash")
    if not FeeCategory.objects.filter(school=school).exists():
        for kind, en, my, code, one_time, optional in FEE_CATEGORIES:
            FeeCategory.objects.create(
                school=school, kind=kind, name_en=en, name_my=my, income_account=accounts[code],
                one_time=one_time, optional=optional,
            )
    if not ExpenseCategory.objects.filter(school=school).exists():
        for code, en, my, kind in CHART:
            if kind == "expense" and code not in (SALARIES, CASH_OVER_SHORT):
                ExpenseCategory.objects.create(school=school, name_en=en, name_my=my, account=accounts[code])
    if not FinanceSettings.objects.filter(school=school).exists():
        FinanceSettings.objects.create(school=school, effective_from=effective_from, status="approved")


def add_money_account(school, user, **data):
    """Each drawer, bank account or wallet gets its own ledger account from 1000 to 1099."""
    used = set(Account.objects.filter(school=school, code__gte="1000", code__lt="1100").values_list("code", flat=True))
    code = next((str(c) for c in range(1000, 1100) if str(c) not in used), None)
    if code is None:
        fail("There are too many money accounts.", "ငွေစာရင်း အရေအတွက် များလွန်းပါသည်။")
    ledger = Account.objects.create(
        school=school, code=code, name_en=data["name_en"], name_my=data["name_my"], type="asset", created_by=user
    )
    return MoneyAccount.objects.create(school=school, ledger=ledger, created_by=user, **data)


def settings_for(school, on=None):
    found = FinanceSettings.objects.filter(
        school=school, status="approved", effective_from__lte=on or timezone.localdate()
    ).first()
    if found is None:
        fail("Approve the finance settings first.", "ဘဏ္ဍာရေးဆက်တင်ကို အရင်အတည်ပြုပါ။")
    return found


def rounded(amount, step=1):
    step = Decimal(step)
    return (Decimal(amount) / step).quantize(Decimal(1), rounding=ROUND_HALF_UP) * step


def next_number(school, prefix, date):
    """Numbers have no gaps: the row lock is held until the surrounding transaction ends."""
    Sequence.objects.get_or_create(school=school, key=prefix, year=date.year)
    row = Sequence.objects.select_for_update().get(school=school, key=prefix, year=date.year)
    row.last += 1
    row.save(update_fields=["last"])
    return f"{prefix}-{date.year}-{row.last:05d}"


def money_transaction(function):
    """
    Run a service as one transaction that first takes its school's posting lock.

    Money transactions touch drawers, periods and number sequences in different orders. Taking this
    lock before any other makes them wait for each other instead of deadlocking. The first argument must be
    the school, the user, or a record of the school.
    """

    @functools.wraps(function)
    def run(first, *args, **kwargs):
        school_id = first.pk if isinstance(first, School) else first.school_id
        with transaction.atomic():
            # "No key" still lets other requests insert ordinary records for this school.
            School.objects.select_for_update(no_key=True).get(pk=school_id)
            return function(first, *args, **kwargs)

    return run


def lock(obj):
    return type(obj)._base_manager.select_for_update(of=("self",)).get(pk=obj.pk)


def check_date(school, date):
    """Return the open period for a date. Locking it means a period cannot close in the middle of a posting."""
    if date > timezone.localdate():
        fail("The date cannot be in the future.", "အနာဂတ်ရက်စွဲ မဖြစ်ရပါ။")
    period = FiscalPeriod.objects.select_for_update().filter(school=school, start__lte=date, end__gte=date).first()
    if period is None:
        fail(f"No fiscal period covers {date}.", f"{date} အတွက် ဘဏ္ဍာရေးကာလ မရှိသေးပါ။")
    if period.status == "closed":
        fail(f"The period {period} is closed.", f"{period.start} မှ {period.end} ကာလကို ပိတ်ပြီးပါပြီ။")
    return period


def check_register(school, account_ids, date):
    """An approved reconciliation closes that drawer or statement up to its date."""
    closed = Reconciliation.objects.filter(
        school=school, status="approved", date__gte=date, account__ledger_id__in=account_ids
    ).select_related("account").first()
    if closed:
        fail(
            f"{closed.account.name_en} is already closed up to {closed.date}. Use a later date.",
            f"{closed.account.name_my} ကို {closed.date} အထိ ပိတ်ပြီးပါပြီ။ နောက်ပိုင်းရက်စွဲကို သုံးပါ။",
        )


def merge(lines):
    out = []
    for account, debit, credit in lines:
        net = Decimal(debit) - Decimal(credit)
        if net:
            out.append((account, max(net, ZERO), max(-net, ZERO)))
    if not out or sum(l[1] for l in out) != sum(l[2] for l in out):
        fail("Debits and credits must be equal.", "ဒက်ဘစ်နှင့် ခရက်ဒစ် တူညီရပါမည်။")
    return out


def post(school, user, date, memo, lines, source_type, source=None, reversal_of=None):
    """lines: (account or account code, debit, credit). Zero lines are dropped."""
    check_date(school, date)
    lines = merge(lines)
    codes = {a for a, _, _ in lines if isinstance(a, str)}
    by_code = {a.code: a for a in Account.objects.filter(school=school, code__in=codes)}
    lines = [(by_code[a] if isinstance(a, str) else a, d, c) for a, d, c in lines]
    check_register(school, [a.pk for a, _, _ in lines], date)
    entry = JournalEntry.objects.create(
        school=school, created_by=user, date=date, memo=memo[:250], status=JournalEntry.POSTED,
        number=next_number(school, "JV", date), source_type=source_type, source_id=source and source.pk,
        reversal_of=reversal_of,
    )
    JournalLine.objects.bulk_create(
        JournalLine(entry=entry, account=a, debit=d, credit=c) for a, d, c in lines
    )
    return entry


@money_transaction
def draft_manual(school, user, date, memo, lines):
    """A manual journal has no effect until a second person approves it."""
    check_date(school, date)
    lines = merge(lines)
    entry = JournalEntry.objects.create(school=school, created_by=user, date=date, memo=memo)
    JournalLine.objects.bulk_create(JournalLine(entry=entry, account=a, debit=d, credit=c) for a, d, c in lines)
    audit(user, "submit", entry)
    return entry


def approve_manual(entry, user):
    check_date(entry.school, entry.date)
    check_register(entry.school, entry.lines.values_list("account_id", flat=True), entry.date)
    entry.number = next_number(entry.school, "JV", entry.date)
    entry.status = JournalEntry.POSTED


@money_transaction
def reverse_manual(entry, user, date):
    entry = lock(entry)
    if entry.source_type != "manual":
        fail(
            "Correct this from the screen that created it (for example a refund or credit note).",
            "ဤအရာကို မူလစာမျက်နှာကနေ ပြင်ပါ (ဥပမာ ငွေပြန်အမ်းခြင်း၊ ခရက်ဒစ်နုတ်)။",
        )
    if entry.status != JournalEntry.POSTED or hasattr(entry, "reversed_by"):
        fail("This entry cannot be reversed.", "ဤစာရင်းသွင်းချက်ကို ပြောင်းပြန်လုပ်၍ မရပါ။")
    if user.pk in (entry.created_by_id, None):
        fail("A different person must reverse this entry.", "ဤစာရင်းကို အခြားသူတစ်ဦးက ပြောင်းပြန်လုပ်ရပါမည်။")
    lines = [(l.account, l.credit, l.debit) for l in entry.lines.select_related("account")]
    result = post(entry.school, user, date, f"Reversal of {entry.number}", lines, "reversal", entry, reversal_of=entry)
    audit(user, "reverse", entry, by=result.number)
    return result


def posted_lines(school, start=None, end=None):
    lines = JournalLine.objects.filter(entry__school=school, entry__status=JournalEntry.POSTED)
    if start:
        lines = lines.filter(entry__date__gte=start)
    if end:
        lines = lines.filter(entry__date__lte=end)
    return lines


def ledger_balance(account, end=None):
    """Debit minus credit up to and including a date."""
    total = posted_lines(account.school, end=end).filter(account=account).aggregate(d=Sum("debit"), c=Sum("credit"))
    return (total["d"] or ZERO) - (total["c"] or ZERO)


def check_funds(account, amount, date):
    if not account.is_active:
        fail("This payment method is switched off.", "ဤငွေပေးချေနည်းကို ပိတ်ထားပါသည်။")
    # Lock so two payouts at the same moment cannot both spend the last money.
    account = lock(account)
    if min(ledger_balance(account.ledger, date), ledger_balance(account.ledger)) < amount:
        fail("There is not enough money in this account.", "ဤငွေစာရင်းမှာ ငွေမလုံလောက်ပါ။")
