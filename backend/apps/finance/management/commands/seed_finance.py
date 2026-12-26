import base64
import datetime
import random
import uuid
from decimal import Decimal

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.academics.models import AcademicYear, Branch, Grade
from apps.accounts.management.commands.seed_demo import DEMO_PASSWORD
from apps.accounts.models import Role, User
from apps.faculty.models import Staff, StaffAttendance
from apps.finance import approvals, billing, ledger, operations
from apps.finance.models import (
    Account, Budget, BudgetLine, Concession, Correction, ExpenseCategory, FeeCategory, FeeItem, FeeStructure,
    FinanceMember, Installment, Invoice, Letterhead, MoneyAccount, SalaryAdvance, SalaryProfile, StudentFeeOption, Supplier,
)
from apps.schools.models import School
from apps.students.models import Guardian, Student

D = datetime.date
NAMES = [
    ("Aye Chan", "အေးချမ်း"), ("Hnin Ei", "နှင်းအိ"), ("Kyaw Zin", "ကျော်ဇင်"), ("Min Khant", "မင်းခန့်"), ("Su Su", "စုစု"),
    ("Thiri", "သီရိ"), ("Zaw Lin", "ဇော်လင်း"), ("May Thu", "မေသူ"), ("Phyo Wai", "ဖြိုးဝေ"), ("Ei Mon", "အိမွန်"),
    ("Htet Aung", "ထက်အောင်"), ("Nandar", "နန္ဒာ"), ("Yoon Wadi", "ယွန်းဝတီ"), ("Thant Zin", "သန့်ဇင်"), ("Khin Sandi", "ခင်စန္ဒီ"),
    ("Wai Yan", "ဝေယံ"),
]
GUARDIANS = [("Daw Mya", "ဒေါ်မြ"), ("U Tun", "ဦးထွန်း"), ("Daw Hla", "ဒေါ်လှ"), ("U Maung", "ဦးမောင်"), ("Daw Nwe", "ဒေါ်နွယ်"), ("U Win", "ဦးဝင်း")]
STAFF = [
    ("Daw Khin Mar", "ဒေါ်ခင်မာ", "Teacher", "ဆရာမ", 420000), ("U Zaw Min", "ဦးဇော်မင်း", "Teacher", "ဆရာ", 420000),
    ("Daw Thida", "ဒေါ်သီတာ", "Teacher", "ဆရာမ", 390000), ("Daw Yin Yin", "ဒေါ်ယဉ်ယဉ်", "Teacher", "ဆရာမ", 380000),
    ("U Aung Ko", "ဦးအောင်ကို", "Office staff", "ရုံးဝန်ထမ်း", 300000), ("Daw San San", "ဒေါ်စန်းစန်း", "Cleaner", "သန့်ရှင်းရေး", 220000),
]
PIXEL = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" "1f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082"
)


class Command(BaseCommand):
    help = "Create a fictional school with a half year of finance data. Only works with DJANGO_DEBUG=1."

    def handle(self, **options):
        if not settings.DEBUG:
            raise CommandError("Demo data is only for development (DJANGO_DEBUG=1).")
        if timezone.localdate() < D(2026, 12, 20):
            raise CommandError("The demo covers April to December 2026, so today's date must be later than that.")
        call_command("seed_demo", stdout=self.stdout)
        if Student.objects.exists():
            raise CommandError("Finance demo data is already here. Use an empty database to create it again.")
        with transaction.atomic():
            seed()
        self.stdout.write(f"Finance is ready. Password for all of these: {DEMO_PASSWORD}")
        for name, what in LOGINS:
            self.stdout.write(f"  {name}@demo.zeeqwat.test: {what}")


LOGINS = [("finance", "school clerk"), ("cashier", "cashier"), ("manager", "finance manager"), ("admin", "school admin, approves")]


def approve(item, user):
    return approvals.decide(user, approvals.KIND_OF[type(item)], item.pk, True)


# Scans as "SAMPLE ONLY - not a real payment code".
SAMPLE_QR = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAIwAAACMAQAAAACGu3yTAAAA90lEQVR42t1WwQ3DQAyysgD7b8kGLnB5tZ9K5JWrklwjFWEMvs5+"
    "L877XnFmCC453i6v+Vn/vdJvhUhiF9l2WOIjIBPMtsXStcA+grU7RuuxLFLUQq+X+3ivto+xht2Be1/pBcHAN6adDS9dEUsVsudF"
    "G0yP0a3to6w1+liwtkZHSIygUusMnUQm4thWe0dbRjVWW6NwJq4/VVbaW67ziGkbXmJjnxoVrfanxMFhVuZRAbLwSXipvZrnibr5"
    "yn5OGMNFtnkMG8uWADxwDll776ef98ikSMX1OYQwghtaY8X+pvbAOcRMMOaQbPs4JnQGRuuvd///+gDyLw9/cz5NlAAAAABJRU5E"
    "rkJggg=="
)


def sample_qr():
    return ContentFile(SAMPLE_QR, name=f"{uuid.uuid4().hex}.png")


def picture():
    return ContentFile(PIXEL, name=f"{uuid.uuid4().hex}.png")


def seed():
    rng = random.Random(7)
    school = School.objects.get(code="demo")
    Letterhead.objects.create(
        school=school, name_my="ဇီးကွက် နမူနာကျောင်း", address_en="Sample Street, Yangon", address_my="နမူနာလမ်း၊ ရန်ကုန်", phone="09 000 000 000"
    )
    branch = Branch.objects.create(school=school, name_en="Main branch", name_my="ပင်မကျောင်းခွဲ")
    person = lambda name: User.objects.get(email=f"{name}@demo.zeeqwat.test")  # noqa: E731
    admin, clerk, parent = person("admin"), person("finance"), person("parent1")
    manager, cashier = (
        User.objects.create_user(f"{name}@demo.zeeqwat.test", full_name, password=DEMO_PASSWORD, role=Role.FINANCE, school=school, preferred_language="my")
        for name, full_name in (("manager", "U Kyaw Kyaw"), ("cashier", "Ma Su"))
    )
    # The clerk comes from seed_demo. The people in the finance office read Burmese first.
    User.objects.filter(pk=clerk.pk).update(preferred_language="my")
    for user, place in ((manager, "manager"), (clerk, "clerk"), (cashier, "cashier")):
        FinanceMember.objects.create(school=school, user=user, position=place)

    ledger.setup_school(school, D(2026, 4, 1))
    operations.add_fiscal_year(school, admin, D(2026, 4, 1))
    cash = MoneyAccount.objects.get(school=school)
    bank = ledger.add_money_account(school, admin, name_en="School bank account", name_my="ကျောင်းဘဏ်စာရင်း", kind="bank", number="0000-SAMPLE")
    wallet = ledger.add_money_account(school, admin, name_en="KBZPay", name_my="KBZPay", kind="wallet", number="09 000 000 001", qr=sample_qr())
    ledger.add_money_account(school, admin, name_en="AYA Pay", name_my="AYA Pay", kind="wallet", number="09 000 000 002", qr=sample_qr())
    ledger.add_money_account(school, admin, name_en="QR code (MMQR)", name_my="QR ကုဒ် (MMQR)", kind="wallet", qr=sample_qr())
    opening = Account.objects.get(school=school, code=ledger.OPENING)
    entry = ledger.draft_manual(
        school, clerk, D(2026, 4, 1), "Opening balances",
        [(bank.ledger, 18000000, 0), (cash.ledger, 1000000, 0), (opening, 0, 19000000)],
    )
    approve(entry, manager)

    year = AcademicYear.objects.create(school=school, name_en="2026–2027", name_my="၂၀၂၆–၂၀၂၇", start=D(2026, 6, 1), end=D(2027, 3, 31))
    before = AcademicYear.objects.create(school=school, name_en="2025–2026", name_my="၂၀၂၅–၂၀၂၆", start=D(2025, 6, 1), end=D(2026, 3, 31))
    grades = [
        Grade.objects.create(school=school, order=i, name_en=en, name_my=my)
        for i, (en, my) in enumerate([("KG", "သူငယ်တန်း"), ("Grade 1", "ပထမတန်း"), ("Grade 2", "ဒုတိယတန်း"), ("Grade 3", "တတိယတန်း"), ("Grade 5", "ပဉ္စမတန်း")])
    ]
    fees = {c.kind: c for c in FeeCategory.objects.filter(school=school)}
    guardians = [
        Guardian.objects.create(school=school, name_en=en, name_my=my, phone=f"09 000 000 1{i:02d}", user=parent if i == 0 else None)
        for i, (en, my) in enumerate(GUARDIANS * 4)
    ]
    students = []
    for i in range(40):
        en, my = NAMES[(i * 7 + i // 16) % 16]
        student = Student.objects.create(
            school=school, branch=branch, grade=grades[4 - i % 5], guardian=guardians[i % len(guardians)], code=f"S{i + 1:03d}",
            name_en=en, name_my=my, section="A", admission_year=year if i % 5 == 4 or i % 9 == 0 else before,
        )
        students.append(student)
        for kind, every in (("transport", 3), ("hostel", 10)):
            if i % every == 1:
                StudentFeeOption.objects.create(school=school, student=student, category=fees[kind], created_by=clerk)

    structures = []
    for i, grade in enumerate(grades):
        structure = FeeStructure.objects.create(
            school=school, created_by=clerk, academic_year=year, grade=grade, effective_from=D(2026, 6, 1), late_fee=5000, grace_days=7
        )
        for kind, amount in (("admission", 150000), ("tuition", 900000 + 90000 * i), ("hostel", 1200000), ("transport", 300000), ("other", 60000)):
            FeeItem.objects.create(structure=structure, category=fees[kind], amount=amount)
        for order, (percent, due) in enumerate([(40, D(2026, 6, 20)), (30, D(2026, 9, 20)), (30, D(2026, 12, 20))], 1):
            Installment.objects.create(structure=structure, order=order, percent=percent, due_date=due)
        structure = approve(structure, admin)
        structure.status = "published"
        structure.save()
        structures.append(structure)

    for student, kind, percent, who in ((students[1], "sibling", 10, manager), (students[6], "scholarship", 50, admin)):
        approve(Concession.objects.create(
            school=school, created_by=clerk, student=student, kind=kind, category=fees["tuition"], percent=percent,
            starts=D(2026, 6, 1), ends=D(2027, 3, 31), reason="Demo", evidence=picture(),
        ), who)

    categories = {c.account.code: c for c in ExpenseCategory.objects.filter(school=school).select_related("account")}
    budget = Budget.objects.create(
        school=school, created_by=clerk, name_en="School year budget", name_my="ပညာသင်နှစ် ဘတ်ဂျက်", kind="annual", start=D(2026, 4, 1), end=D(2027, 3, 31)
    )
    for code, amount in (("5010", 3000000), ("5020", 2500000), ("5030", 900000), ("5040", 1200000), ("5050", 1000000)):
        BudgetLine.objects.create(budget=budget, category=categories[code], amount=amount)
    approve(budget, admin)
    suppliers = [
        Supplier.objects.create(school=school, name_en=en, name_my=my)
        for en, my in (("Sample Stationery", "နမူနာ စာရေးကိရိယာဆိုင်"), ("Sample Repairs", "နမူနာ ပြုပြင်ရေး"))
    ]
    for i, (en, my, pos_en, pos_my, base) in enumerate(STAFF, 1):
        person = Staff.objects.create(school=school, code=f"T{i:02d}", name_en=en, name_my=my, position_en=pos_en, position_my=pos_my)
        SalaryProfile.objects.create(school=school, created_by=clerk, staff=person, base=base, allowance=30000, deduction=6000)
        for month in range(6, 13):
            StaffAttendance.objects.create(
                staff=person, month=D(2026, month, 1), working_days=22, unpaid_leave_days=1 if (i + month) % 9 == 0 else 0, approved=True
            )

    def pay(student, amount, date, account):
        payment = billing.record_payment(
            student, cashier, account, date, amount, uuid.uuid4(), reference="" if account.kind == "cash" else f"DEMO-{rng.randrange(10**8):08d}"
        )
        return billing.verify_payment(payment, clerk, True) if payment.status == "pending" else payment

    def bill(order, date, chance):
        for structure in structures:
            billing.bill_installment(structure.installments.get(order=order), clerk, date)
        for invoice in Invoice.objects.filter(school=school, installment__order=order).select_related("student__school").order_by("id"):
            if rng.random() < chance:
                when = date + datetime.timedelta(days=rng.randrange(2, 24))
                amount = invoice.balance if rng.random() < 0.85 else (invoice.balance / 2).quantize(Decimal(1))
                if amount:
                    pay(invoice.student, amount, when, rng.choice([cash, bank, wallet, wallet]))

    def spend(code, amount, date, en, supplier=None, done=True):
        expense = operations.create_expense(
            school, clerk, kind="expense", category=categories[code], supplier=supplier, date=date, description=en,
            amount=Decimal(amount), evidence=picture(),
        )
        if done:
            approve(expense, admin)
            operations.pay_expense(expense, cashier, bank, date)
        return expense

    def month_costs(month):
        spend("5010", 210000 + rng.randrange(8) * 10000, D(2026, month, 12), "လျှပ်စစ်မီတာခ")
        spend("5020", 120000 + rng.randrange(9) * 10000, D(2026, month, 18), "သင်ထောက်ကူပစ္စည်း", suppliers[0])
        if month % 2:
            spend("5030", 230000, D(2026, month, 22), "စာသင်ခန်း ပြုပြင်", suppliers[1])

    def salaries(month, day):
        run = operations.submit_payroll(operations.create_payroll(school, clerk, D(2026, month, 1)), clerk)
        approve(run, admin)
        operations.pay_payroll(run, clerk, bank, D(2026, month, day))

    bill(1, D(2026, 6, 1), 0.98)
    bill(2, D(2026, 9, 1), 0.9)
    for month in range(6, 12):
        month_costs(month)
        salaries(month, 28)
    advance = SalaryAdvance.objects.create(
        school=school, created_by=clerk, staff=Staff.objects.get(school=school, code="T05"), amount=200000, monthly=50000, reason="Demo"
    )
    operations.pay_advance(approve(advance, manager), clerk, bank, D(2026, 11, 29))

    for account in (cash, bank, wallet):
        balance = ledger.ledger_balance(account.ledger, D(2026, 11, 30))
        approve(operations.create_reconciliation(school, clerk, account, D(2026, 11, 30), balance), manager)
    for period in school_periods(school, D(2026, 11, 30)):
        operations.close_period(period, manager)

    # December stays open, with work waiting on every desk.
    today = timezone.localdate()
    bill(3, D(2026, 12, 1), 0.55)
    month_costs(12)
    spend("5030", 260000, D(2026, 12, 23), "ရေပိုက် ပြုပြင်", suppliers[1], done=False)
    spend("5040", 180000, D(2026, 12, 24), "နှစ်သစ်ကူးပွဲ", done=False)
    unpaid = list(Invoice.objects.filter(school=school, balance__gt=0).select_related("student__school").order_by("-id")[:4])
    for invoice, reference in zip(unpaid[:2], ("DEMO-WAIT-1", "DEMO-WAIT-2")):
        billing.record_payment(invoice.student, cashier, wallet, today, invoice.balance, uuid.uuid4(), reference, picture())
    Concession.objects.create(
        school=school, created_by=clerk, student=unpaid[2].student, kind="waiver", invoice=unpaid[2], percent=30,
        starts=today, ends=today, reason="မိသားစု အခက်အခဲ", evidence=picture(),
    )
    owed = sum(i.balance for i in students[0].invoices.all())
    extra = pay(students[0], owed + 80000, today, cash)
    Correction.objects.create(
        school=school, created_by=cashier, kind="refund", payment=extra, amount=extra.unallocated, reason="ပိုပေးမိ၍"
    )


def school_periods(school, end):
    from apps.finance.models import FiscalPeriod

    return FiscalPeriod.objects.filter(school=school, end__lte=end).order_by("start")
