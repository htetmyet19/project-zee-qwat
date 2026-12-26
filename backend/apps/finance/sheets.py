"""Excel out and in. Exports are plain tables, ready for filters and pivots. Imports use the same services as the screens."""
import datetime
import io
import uuid
from collections import Counter
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo

from apps.audit.models import AuditLog, audit
from apps.common.errors import BizError, fail
from apps.faculty.models import Staff
from apps.students.models import Student

from . import billing, operations
from .ledger import money_transaction
from .models import ZERO, FeeCategory, Invoice, MoneyAccount, Payment, SalaryProfile, Supplier

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
BRAND = PatternFill("solid", fgColor="35693A")  # --brand-primary in frontend/app/globals.css
WORDS = {
    "draft": ("Not sent yet", "မတင်ရသေး"), "submitted": ("Waiting for approval", "ခွင့်ပြုချက်စောင့်"), "approved": ("Approved", "ခွင့်ပြုပြီး"),
    "rejected": ("Not approved", "ခွင့်မပြုပါ"), "pending": ("To be checked", "စစ်ဆေးရန်"), "posted": ("Recorded", "စာရင်းဝင်ပြီး"),
    "reversed": ("Cancelled", "ပယ်ဖျက်ပြီး"), "paid": ("Paid", "ပေးချေပြီး"), "partial": ("Partly paid", "တစ်ဝက်တစ်ပျက် ပေးပြီး"),
    "open": ("Not paid yet", "မပေးရသေး"), "overdue": ("Late", "ရက်လွန်နေ"), "credited": ("Taken off", "လျှော့ပေးပြီး"), "done": ("Done", "ပြီးစီး"),
    "replaced": ("Replaced", "အစားထိုးပြီး"),
    "expense": ("Expense", "စရိတ်"), "purchase": ("Purchase", "ဝယ်ယူမှု"), "petty_cash": ("Petty cash", "အသေးသုံးငွေ"),
    "scholarship": ("Scholarship", "ပညာသင်ဆု"), "sibling": ("Sibling discount", "မောင်နှမလျှော့ငွေ"), "waiver": ("Fee waiver", "ကင်းလွတ်ခွင့်"), "other": ("Other", "အခြား"),
    "refund": ("Money back", "ငွေပြန်အမ်း"), "credit_note": ("Lower a bill", "ငွေတောင်းခံလွှာ လျှော့"), "reversal": ("Cancel a receipt", "ပြေစာ ပယ်ဖျက်"),
}


class L:
    """Picks one language for the names in a file."""

    def __init__(self, lang):
        self.lang = lang
        self.i = 0 if lang == "en" else 1

    def name(self, item):
        return (getattr(item, f"name_{self.lang}") or str(item)) if item else ""

    def word(self, key):
        return WORDS.get(key, (key, key))[self.i]


# ---------- Exports: (English, Burmese, type, value) per column ----------

T, M, D, N = "text", "money", "date", "number"


def _students(queryset):
    students = list(queryset)
    sums = lambda model, field, **kw: dict(  # noqa: E731
        model.objects.filter(student__in=[s.pk for s in students], **kw).order_by().values_list("student").annotate(s=Sum(field))
    )
    owed, credit = sums(Invoice, "balance"), sums(Payment, "unallocated", status="posted")
    for student in students:
        student.owed, student.credit = owed.get(student.pk) or ZERO, credit.get(student.pk) or ZERO
        yield student


def _state(invoice):
    if invoice.balance == 0:
        return "paid" if invoice.paid else "credited"
    if invoice.due_date < timezone.localdate():
        return "overdue"
    return "partial" if invoice.paid else "open"


def _children(field):
    return lambda queryset: (child for parent in queryset for child in getattr(parent, field).all())


def _usage(queryset):
    for budget in queryset:
        for row in operations.budget_usage(budget):
            yield budget, row


PUPIL = [
    ("Student ID", "ကျောင်းသားအမှတ်", T, lambda x, l: x.student.code), ("Student", "ကျောင်းသား", T, lambda x, l: l.name(x.student)),
    ("Grade", "အတန်း", T, lambda x, l: l.name(x.student.grade)),
]
SALARY = [("Staff ID", "ဝန်ထမ်းအမှတ်"), ("Staff", "ဝန်ထမ်း"), ("Salary", "လစာ"), ("Allowance", "ထောက်ပံ့ကြေး"), ("Monthly deduction", "လစဉ်ဖြတ်တောက်ငွေ")]

# name: (title, date field for "from/until", extra relations, rows from the queryset, columns)
EXPORTS = {
    "students": (("Students", "ကျောင်းသားများ"), None, (), _students, [
        ("Student ID", "ကျောင်းသားအမှတ်", T, lambda x, l: x.code), ("Student", "ကျောင်းသား", T, lambda x, l: l.name(x)),
        ("Grade", "အတန်း", T, lambda x, l: l.name(x.grade)), ("Branch", "ကျောင်းခွဲ", T, lambda x, l: l.name(x.branch)),
        ("Parent", "မိဘ", T, lambda x, l: l.name(x.guardian)), ("Phone", "ဖုန်း", T, lambda x, l: x.guardian.phone),
        ("Has to pay", "ပေးရန်ကျန်", M, lambda x, l: x.owed), ("Paid in advance", "ကြိုတင်ငွေ", M, lambda x, l: x.credit),
    ]),
    "invoices": (("Bills", "ငွေတောင်းခံလွှာများ"), "issue_date", (), iter, [
        ("Bill number", "ငွေတောင်းခံလွှာအမှတ်", T, lambda x, l: x.number), *PUPIL,
        ("Bill date", "တောင်းခံသည့်ရက်", D, lambda x, l: x.issue_date), ("Pay by", "နောက်ဆုံးရက်", D, lambda x, l: x.due_date),
        ("Total", "စုစုပေါင်း", M, lambda x, l: x.total), ("Taken off", "လျှော့ပေးငွေ", M, lambda x, l: x.credited),
        ("Paid", "ပေးပြီးငွေ", M, lambda x, l: x.paid), ("Still to pay", "ပေးရန်ကျန်", M, lambda x, l: x.balance),
        ("Status", "အခြေအနေ", T, lambda x, l: l.word(_state(x))),
    ]),
    "payments": (("Payments", "ငွေပေးချေမှုများ"), "date", (), iter, [
        ("Date", "ရက်စွဲ", D, lambda x, l: x.date), ("Receipt", "ပြေစာအမှတ်", T, lambda x, l: x.number), *PUPIL,
        ("Paid by", "ပေးချေနည်း", T, lambda x, l: l.name(x.account)), ("Transfer number", "ငွေလွှဲအမှတ်စဉ်", T, lambda x, l: x.reference),
        ("Amount", "ပမာဏ", M, lambda x, l: x.amount), ("Paid in advance", "ကြိုတင်ငွေ", M, lambda x, l: x.unallocated),
        ("Status", "အခြေအနေ", T, lambda x, l: l.word(x.status)), ("Recorded by", "စာရင်းသွင်းသူ", T, lambda x, l: l.name(x.created_by)),
        ("Checked by", "စစ်ဆေးသူ", T, lambda x, l: l.name(x.verified_by)),
    ]),
    "concessions": (("Discounts", "လျှော့ငွေများ"), None, ("student__grade",), iter, [
        *PUPIL, ("Kind", "အမျိုးအစား", T, lambda x, l: l.word(x.kind)), ("Fee", "ကြေး", T, lambda x, l: l.name(x.category)),
        ("Percent", "ရာခိုင်နှုန်း", N, lambda x, l: x.percent), ("Amount", "ပမာဏ", M, lambda x, l: x.amount),
        ("From", "စတင်ရက်", D, lambda x, l: x.starts), ("Until", "ကုန်ဆုံးရက်", D, lambda x, l: x.ends),
        ("Reason", "အကြောင်းရင်း", T, lambda x, l: x.reason), ("Status", "အခြေအနေ", T, lambda x, l: l.word(x.status)),
    ]),
    "corrections": (("Refunds and mistakes", "ငွေပြန်အမ်း၊ အမှားပြင်"), "created_at__date", (), iter, [
        ("Student ID", "ကျောင်းသားအမှတ်", T, lambda x, l: (x.payment or x.invoice).student.code),
        ("Student", "ကျောင်းသား", T, lambda x, l: l.name((x.payment or x.invoice).student)),
        ("Kind", "အမျိုးအစား", T, lambda x, l: l.word(x.kind)), ("Receipt or bill", "ပြေစာ/ငွေတောင်းခံလွှာ", T, lambda x, l: str(x.payment or x.invoice)),
        ("Amount", "ပမာဏ", M, lambda x, l: x.amount), ("Reason", "အကြောင်းရင်း", T, lambda x, l: x.reason),
        ("Status", "အခြေအနေ", T, lambda x, l: l.word(x.status)), ("Paid on", "ပေးသည့်ရက်", D, lambda x, l: x.paid_on),
    ]),
    "expenses": (("Expenses", "စရိတ်များ"), "date", (), iter, [
        ("Date", "ရက်စွဲ", D, lambda x, l: x.date), ("Number", "အမှတ်", T, lambda x, l: x.number),
        ("Kind of expense", "စရိတ်အမျိုးအစား", T, lambda x, l: l.name(x.category)), ("What for", "ဘာအတွက်", T, lambda x, l: x.description),
        ("Shop or supplier", "ဆိုင်/ပေးသွင်းသူ", T, lambda x, l: l.name(x.supplier)), ("How it was bought", "ဝယ်ယူပုံ", T, lambda x, l: l.word(x.kind)),
        ("Amount", "ပမာဏ", M, lambda x, l: x.amount), ("Status", "အခြေအနေ", T, lambda x, l: l.word(x.status)),
        ("Voucher", "ဘောက်ချာအမှတ်", T, lambda x, l: x.voucher), ("Paid on", "ပေးသည့်ရက်", D, lambda x, l: x.paid_on),
        ("Paid from", "ပေးသည့်စာရင်း", T, lambda x, l: l.name(x.paid_from)), ("Asked by", "တင်သူ", T, lambda x, l: l.name(x.created_by)),
        ("Approved by", "ခွင့်ပြုသူ", T, lambda x, l: l.name(x.decided_by) if x.status in ("approved", "paid") else ""),
    ]),
    "suppliers": (("Shops and suppliers", "ဆိုင်နှင့် ပေးသွင်းသူများ"), None, (), iter, [
        ("Burmese name", "မြန်မာအမည်", T, lambda x, l: x.name_my), ("English name", "အင်္ဂလိပ်အမည်", T, lambda x, l: x.name_en), ("Phone", "ဖုန်း", T, lambda x, l: x.phone),
    ]),
    "salaries": (("Salary of each person", "တစ်ဦးချင်း လစာနှုန်း"), None, (), iter, [
        (*SALARY[0], T, lambda x, l: x.staff.code), (*SALARY[1], T, lambda x, l: l.name(x.staff)), (*SALARY[2], M, lambda x, l: x.base),
        (*SALARY[3], M, lambda x, l: x.allowance), (*SALARY[4], M, lambda x, l: x.deduction),
    ]),
    "payroll": (("Salaries by month", "လအလိုက် လစာ"), "month", ("items__staff", "items__run"), _children("items"), [
        ("Month", "လ", D, lambda x, l: x.run.month), ("Staff ID", "ဝန်ထမ်းအမှတ်", T, lambda x, l: x.staff.code), ("Staff", "ဝန်ထမ်း", T, lambda x, l: l.name(x.staff)),
        ("Salary", "လစာ", M, lambda x, l: x.base), ("Allowance", "ထောက်ပံ့ကြေး", M, lambda x, l: x.allowance), ("Extra pay", "အပိုကြေး", M, lambda x, l: x.extra),
        ("Days absent", "လစာမဲ့ခွင့်ရက်", N, lambda x, l: x.unpaid_days), ("Cut for absence", "ခွင့်ရက်ဖြတ်ငွေ", M, lambda x, l: x.absence_cut),
        ("Deductions", "ဖြတ်တောက်ငွေ", M, lambda x, l: x.deduction), ("Advance taken back", "ကြိုတင်လစာ ပြန်ဖြတ်", M, lambda x, l: x.advance_cut),
        ("Receives", "လက်ခံရမည့်ငွေ", M, lambda x, l: x.net), ("Status", "အခြေအနေ", T, lambda x, l: l.word(x.run.status)),
    ]),
    "budgets": (("Budget", "ဘတ်ဂျက်"), None, (), _usage, [
        ("Budget", "ဘတ်ဂျက်", T, lambda x, l: l.name(x[0])), ("From", "စတင်ရက်", D, lambda x, l: x[0].start), ("Until", "ကုန်ဆုံးရက်", D, lambda x, l: x[0].end),
        ("Kind of expense", "စရိတ်အမျိုးအစား", T, lambda x, l: x[1]["category"][l.lang]), ("Planned", "လျာထားငွေ", M, lambda x, l: x[1]["amount"]),
        ("Paid", "ပေးပြီးငွေ", M, lambda x, l: x[1]["paid"]), ("Approved, not paid", "ခွင့်ပြုပြီး မပေးရသေး", M, lambda x, l: x[1]["committed"]),
        ("Left", "ကျန်ငွေ", M, lambda x, l: x[1]["left"]), ("Status", "အခြေအနေ", T, lambda x, l: l.word(x[0].status)),
    ]),
    "journals": (("Account book", "စာရင်းစာအုပ်"), "date", ("lines__entry",), _children("lines"), [
        ("Date", "ရက်စွဲ", D, lambda x, l: x.entry.date), ("Number", "အမှတ်", T, lambda x, l: x.entry.number), ("What happened", "အကြောင်းအရာ", T, lambda x, l: x.entry.memo),
        ("Account code", "ခေါင်းစဉ်ကုဒ်", T, lambda x, l: x.account.code), ("Account", "ခေါင်းစဉ်", T, lambda x, l: l.name(x.account)),
        ("Debit", "ဒက်ဘစ်", M, lambda x, l: x.debit), ("Credit", "ခရက်ဒစ်", M, lambda x, l: x.credit), ("Status", "အခြေအနေ", T, lambda x, l: l.word(x.entry.status)),
    ]),
}


def _put(sheet, row, column, value, kind=T):
    cell = sheet.cell(row, column)
    if value is None or value == "":
        return cell
    if kind == T:
        # Always text, so a name that begins with "=" is never run as a formula.
        cell.value, cell.data_type = str(value), "s"
    else:
        cell.value = value
        cell.number_format = {M: "#,##0", D: "yyyy-mm-dd", N: "0.##"}[kind]
    return cell


def _head(sheet, titles):
    for i, title in enumerate(titles, 1):
        cell = _put(sheet, 1, i, title)
        cell.font, cell.fill, cell.alignment = Font(bold=True, color="FFFFFF"), BRAND, Alignment(vertical="center")
    sheet.row_dimensions[1].height = 26
    sheet.freeze_panes = "A2"


def _save(book):
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def export(parts, school, lang, period=""):
    """parts: [(name, queryset)]. One sheet each, then a sheet that says where the data came from."""
    l = L(lang)
    book = Workbook()
    book.remove(book.active)
    counts = []
    for name, queryset in parts:
        title, _, relations, expand, columns = EXPORTS[name]
        sheet = book.create_sheet(title[l.i][:31])
        _head(sheet, [c[l.i] for c in columns])
        widths = [len(c[l.i]) for c in columns]
        line = 1
        for item in expand(queryset.prefetch_related(*relations)):
            line += 1
            for i, (_, _, kind, get) in enumerate(columns):
                value = get(item, l)
                _put(sheet, line, i + 1, value, kind)
                widths[i] = max(widths[i], len(f"{value:,.0f}") if kind == M and value is not None else len(str(value or "")))
        for i, width in enumerate(widths, 1):
            sheet.column_dimensions[get_column_letter(i)].width = min(width + 5, 48)
        if line > 1:
            table = Table(displayName=f"zq_{name}", ref=f"A1:{get_column_letter(len(columns))}{line}")
            table.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=True)
            sheet.add_table(table)
        counts.append((title[l.i], line - 1, EXPORTS[name][1]))
    about = book.create_sheet(("About", "ဖိုင်အကြောင်း")[l.i])
    facts = [
        (("School", "ကျောင်း"), l.name(school)),
        (("Made on", "ထုတ်သည့်ရက်"), str(timezone.localdate())), (("Money is in kyat (MMK)", "ငွေပမာဏများသည် ကျပ်ဖြစ်ပါသည်"), ""), (("", ""), ""),
        (("Sheet", "စာမျက်နှာ"), ("Rows", "အတန်းရေ")[l.i]),
    ]
    _put(about, len(facts), 3, ("Dates", "ကာလ")[l.i]).font = Font(bold=True)
    for row, (label, value) in enumerate(facts, 1):
        _put(about, row, 1, label[l.i]).font = Font(bold=True)
        _put(about, row, 2, value)
    for row, (title, count, dated) in enumerate(counts, len(facts) + 1):
        _put(about, row, 1, title)
        about.cell(row, 2, count)
        _put(about, row, 3, (period if dated else ("All", "အားလုံး")[l.i]) if period else ("The rows shown on the screen", "မျက်နှာပြင်တွင် ပြထားသောအတန်းများ")[l.i])
    about.column_dimensions["A"].width, about.column_dimensions["B"].width, about.column_dimensions["C"].width = 36, 32, 32
    return _save(book)


def between(name, queryset, start, end):
    field = EXPORTS[name][1]
    return queryset.filter(**{f"{field}__gte": start, f"{field}__lte": end}) if field else queryset


def log(user, action, en, **detail):
    AuditLog.objects.create(school=user.school, user=user, action=action, object_type="excel", object_id=0, label=en, detail={k: str(v) for k, v in detail.items()})


# ---------- Imports ----------

MAX_ROWS = 300  # every row is really posted, also in the preview, while other people wait for their turn
DIGITS = str.maketrans("၀၁၂၃၄၅၆၇၈၉", "0123456789")


class Field:
    """One column of an import file. `find` names the list its value must come from."""

    def __init__(self, key, en, my, kind=T, required=True, find=None, least=1, length=160):
        self.key, self.titles, self.kind, self.required, self.find, self.least, self.length = key, (en, my), kind, required, find, least, length

    def read(self, value, lists):
        en, my = self.titles
        if isinstance(value, float) and value.is_integer():
            value = int(value)  # Excel stores a code such as 1001 as 1001.0
        text = "" if value is None else str(value).strip()
        if not text:
            if self.required:
                fail(f"{en} is empty.", f"{my} ဗလာဖြစ်နေပါတယ်။")
            return None if self.kind != T or self.find else ""
        if self.find:
            found = lists[self.find].get(text.translate(DIGITS).casefold()) or lists[self.find].get(text.casefold())
            if found is None:
                fail(f"{en} “{text[:60]}” was not found.", f"{my} “{text[:60]}” ကို ရှာမတွေ့ပါ။")
            return found
        try:
            if self.kind == D:
                return operations._date(value if isinstance(value, datetime.date) else text.translate(DIGITS))
            if self.kind == M:
                amount = operations._number(text.translate(DIGITS))
                if not self.least <= amount < Decimal(10) ** 12:
                    raise ValueError
                return amount
        except (ValueError, InvalidOperation):
            fail(f"{en} “{text[:60]}” is not correct.", f"{my} “{text[:60]}” မမှန်ပါ။")
        if len(text) > self.length:
            fail(f"{en} is too long.", f"{my} စာလုံးရေ များလွန်းပါတယ်။")
        return text


def _by_code(items):
    return {i.code.casefold(): i for i in items}


def _by_name(items):
    return {getattr(i, n).strip().casefold(): i for i in items for n in ("name_en", "name_my")}


LISTS = {
    "students": lambda school: _by_code(Student.objects.filter(school=school, is_active=True).select_related("school", "guardian", "grade")),
    "staff": lambda school: _by_code(Staff.objects.filter(school=school, is_active=True)),
    "accounts": lambda school: _by_name(MoneyAccount.objects.filter(school=school, is_active=True)),
    "fees": lambda school: _by_name(FeeCategory.objects.filter(school=school)),
}


class Seen:
    """Tells a row that is already in the system from a second real one: compares how often each occurs."""

    def __init__(self):
        self.before, self.here = {}, Counter()

    def __call__(self, key, queryset):
        if key not in self.before:
            self.before[key] = queryset.distinct().count()
        self.here[key] += 1
        return self.here[key] <= self.before[key]


def _pupil(student):
    return {"en": f"{student.code} {student.name_en}", "my": f"{student.code} {student.name_my}"}


def _payment(user, d, seen):
    student, account, reference = d["student"], d["account"], d["reference"]
    same = Payment.objects.filter(student=student, account=account, date=d["date"], amount=d["amount"], reference__iexact=reference, status__in=["pending", "posted"])
    known = seen((student.pk, account.pk, d["date"], d["amount"], reference.casefold()), same)
    if not known:
        if d["date"] > timezone.localdate():
            fail("The date is in the future.", "ရက်စွဲက အနာဂတ်ဖြစ်နေပါတယ်။")
        billing.record_payment(student, user, account, d["date"], d["amount"], uuid.uuid4(), reference)
    return "same" if known else "new", _pupil(student), d["amount"]


def _charge(user, d, seen):
    student, fee, text = d["student"], d["fee"], d["text"]
    same = Invoice.objects.filter(
        student=student, installment=None, issue_date=d["date"], lines__category=fee, lines__amount=d["amount"], lines__text_en=text or fee.name_en
    )
    known = seen((student.pk, fee.pk, d["date"], d["amount"], text), same)
    if not known:
        if d["date"] > timezone.localdate():
            fail("The date is in the future.", "ရက်စွဲက အနာဂတ်ဖြစ်နေပါတယ်။")
        billing.charge_once(student, user, d["date"], d["due"], fee, d["amount"], text)
    return "same" if known else "new", _pupil(student), d["amount"]


def _salary(user, d, seen):
    staff = d["staff"]
    if seen(staff.pk, SalaryProfile.objects.none()) or seen.here[staff.pk] > 1:
        fail("This person is in the file twice.", "ဒီဝန်ထမ်းက ဖိုင်ထဲမှာ နှစ်ခါ ပါနေပါတယ်။")
    values = {k: d[k] or ZERO for k in ("base", "allowance", "deduction")}
    item = SalaryProfile.objects.filter(staff=staff).first()
    state = "new" if item is None else "same" if all(getattr(item, k) == v for k, v in values.items()) else "changed"
    if state != "same":
        item = item or SalaryProfile(staff=staff, school=user.school, created_by=user)
        for key, value in values.items():
            setattr(item, key, value)
        item.save()
        audit(user, "create" if state == "new" else "edit", item, **values)
    return state, _pupil(staff), values["base"]


def _supplier(user, d, seen):
    my, en = d["name_my"], d["name_en"] or d["name_my"]
    known = Supplier.objects.filter(school=user.school, name_my__iexact=my).exists()
    if not known:
        audit(user, "create", Supplier.objects.create(school=user.school, created_by=user, name_my=my, name_en=en, phone=d["phone"]))
    return "same" if known else "new", {"en": en, "my": my}, None


STUDENT = Field("student", "Student ID", "ကျောင်းသားအမှတ်", find="students")
IMPORTS = {
    "payments": (("Payments", "ငွေပေးချေမှုများ"), _payment, [
        STUDENT, Field("date", "Date", "ရက်စွဲ", D), Field("amount", "Amount", "ပမာဏ", M), Field("account", "Paid by", "ပေးချေနည်း", find="accounts"),
        Field("reference", "Transfer number", "ငွေလွှဲအမှတ်စဉ်", required=False, length=80),
    ]),
    "charges": (("Bills", "ငွေတောင်းခံလွှာများ"), _charge, [
        STUDENT, Field("fee", "Fee", "ကြေး", find="fees"), Field("amount", "Amount", "ပမာဏ", M), Field("date", "Bill date", "တောင်းခံသည့်ရက်", D),
        Field("due", "Pay by", "နောက်ဆုံးရက်", D), Field("text", "What it is for", "ဘာအတွက်", required=False),
    ]),
    "salaries": (("Salaries", "လစာနှုန်းများ"), _salary, [
        Field("staff", *SALARY[0], find="staff"), Field("base", *SALARY[2], M), Field("allowance", *SALARY[3], M, required=False, least=0),
        Field("deduction", *SALARY[4], M, required=False, least=0),
    ]),
    "suppliers": (("Suppliers", "ပေးသွင်းသူများ"), _supplier, [
        Field("name_my", "Burmese name", "မြန်မာအမည်", length=120), Field("name_en", "English name", "အင်္ဂလိပ်အမည်", required=False, length=120),
        Field("phone", "Phone", "ဖုန်း", required=False, length=40),
    ]),
}


def template(kind, school, lang):
    """An empty file with the right columns, choices to pick from, and a second sheet that lists them."""
    l = L(lang)
    title, _, fields = IMPORTS[kind]
    book = Workbook()
    sheet, lists = book.active, book.create_sheet(("Lists", "ရွေးရန်စာရင်း")[l.i])
    sheet.title = title[l.i]
    _head(sheet, [f.titles[l.i] + (" *" if f.required else "") for f in fields])
    column = 1
    for i, field in enumerate(fields, 1):
        letter = get_column_letter(i)
        sheet.column_dimensions[letter].width = 24
        for row in range(2, MAX_ROWS + 2):
            sheet.cell(row, i).number_format = {M: "#,##0", D: "yyyy-mm-dd"}.get(field.kind, "@")
        if not field.find:
            continue
        items = list(dict.fromkeys(LISTS[field.find](school).values()))
        coded = field.find in ("students", "staff")
        _put(lists, 1, column, field.titles[l.i]).font = Font(bold=True)
        for row, item in enumerate(items, 2):
            _put(lists, row, column, item.code if coded else l.name(item))
            if coded:
                _put(lists, row, column + 1, l.name(item))
        lists.column_dimensions[get_column_letter(column)].width, lists.column_dimensions[get_column_letter(column + 1)].width = 20, 28
        if items:
            source = get_column_letter(column)
            choice = DataValidation(type="list", formula1=f"'{lists.title}'!${source}$2:${source}${len(items) + 1}", allow_blank=True)
            choice.errorTitle, choice.error = "ZeeQwat", ("Choose a value from the list.", "စာရင်းထဲမှ ရွေးပါ။")[l.i]
            choice.showErrorMessage = True
            sheet.add_data_validation(choice)
            choice.add(f"{letter}2:{letter}{MAX_ROWS + 1}")
        column += 3 if coded else 2
    if kind == "salaries":
        # Starts with today's salaries, so the office only changes what is different.
        for row, item in enumerate(SalaryProfile.objects.filter(school=school, staff__is_active=True).select_related("staff"), 2):
            for i, (value, sort) in enumerate([(item.staff.code, T), (item.base, M), (item.allowance, M), (item.deduction, M)], 1):
                _put(sheet, row, i, value, sort)
    return _save(book)


def _rows(kind, file):
    fields = IMPORTS[kind][2]
    table = operations.read_table(file, MAX_ROWS + 2, first=True)
    head = [str(c or "").replace("*", "").strip().casefold() for c in table[0]] if table else []
    where = {f.key: next((i for i, c in enumerate(head) if c in (f.titles[0].casefold(), f.titles[1].casefold())), None) for f in fields}
    missing = [f for f in fields if f.required and where[f.key] is None]
    if missing:
        fail(
            "These columns are missing: " + ", ".join(f.titles[0] for f in missing) + ". Use the template.",
            "ဒီကော်လံများ မပါပါ - " + "၊ ".join(f.titles[1] for f in missing) + "။ ပုံစံဖိုင်ကို သုံးပါ။",
        )
    rows = [(n, r) for n, r in enumerate(table[1:], 2) if any(str(c).strip() for c in r if c is not None)]
    if not rows:
        fail("The file has no rows to add.", "ဖိုင်ထဲမှာ ထည့်ရန် အတန်း မရှိပါ။")
    if len(table) > MAX_ROWS + 1:
        fail(f"Use at most {MAX_ROWS} rows in one file.", f"ဖိုင်တစ်ခုလျှင် အများဆုံး {MAX_ROWS} တန်းသာ ထည့်ပါ။")
    return [(n, {f.key: r[where[f.key]] if where[f.key] is not None and where[f.key] < len(r) else None for f in fields}) for n, r in rows]


@money_transaction
def run_import(user, kind, file, preview):
    """
    Runs every row for real through the normal services, then takes everything back when it is only a preview
    or when any row is wrong. So the preview finds every problem, and a file is saved completely or not at all.
    """
    _, save, fields = IMPORTS[kind]
    lists = {f.find: LISTS[f.find](user.school) for f in fields if f.find}
    seen, results = Seen(), []
    for number, raw in _rows(kind, file):
        out = {"row": number, "label": None, "amount": None, "error": None}
        try:
            with transaction.atomic():
                out["state"], out["label"], out["amount"] = save(user, {f.key: f.read(raw[f.key], lists) for f in fields}, seen)
        except BizError as error:
            text = str(next((v for v in raw.values() if v not in (None, "")), ""))[:80]
            out.update(state="error", error=error.message, label={"en": text, "my": text})
        results.append(out)
    counts = Counter(r["state"] for r in results)
    saved = not preview and not counts["error"]
    if saved:
        log(user, "import", f"Excel: {IMPORTS[kind][0][0]}", new=counts["new"], changed=counts["changed"], same=counts["same"])
    else:
        transaction.set_rollback(True)
    return {"saved": saved, "rows": results, "counts": {k: counts[k] for k in ("new", "changed", "same", "error")}}
