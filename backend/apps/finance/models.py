from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.common.models import Named, Permanent, SchoolOwned

ZERO = Decimal(0)


def money(**kw):
    kw.setdefault("default", 0)
    return models.DecimalField(max_digits=14, decimal_places=2, **kw)


def positive(name, field="amount"):
    return models.CheckConstraint(condition=Q(**{field + "__gt": 0}), name=name)


class Approvable(SchoolOwned):
    """Submitted by one person, decided by another (see approvals.py)."""

    DRAFT, SUBMITTED, APPROVED, REJECTED = "draft", "submitted", "approved", "rejected"

    status = models.CharField(max_length=12, default=SUBMITTED, editable=False)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, models.PROTECT, related_name="+", null=True, blank=True, editable=False
    )
    decided_at = models.DateTimeField(null=True, blank=True, editable=False)
    decision_note = models.CharField(max_length=250, blank=True, editable=False)

    class Meta:
        abstract = True


# ---------- Settings, periods and accounts ----------


class FinanceMember(models.Model):
    """What a finance user does. The admin sets it; without a row the user is a clerk (see access.py)."""

    POSITIONS = [("manager", "Finance manager"), ("clerk", "School clerk"), ("cashier", "Cashier")]

    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    user = models.OneToOneField(settings.AUTH_USER_MODEL, models.CASCADE, related_name="finance_member")
    position = models.CharField(max_length=8, choices=POSITIONS, default="clerk")

    def __str__(self):
        return f"{self.user} ({self.position})"


class Letterhead(models.Model):
    """What stands at the top of bills and receipts. The shared School record only has one name."""

    school = models.OneToOneField("schools.School", models.PROTECT, related_name="letterhead")
    name_my = models.CharField(max_length=200, blank=True)
    address_en = models.CharField(max_length=250, blank=True)
    address_my = models.CharField(max_length=250, blank=True)
    phone = models.CharField(max_length=60, blank=True)

    def __str__(self):
        return str(self.school)


def letterhead(school):
    head = Letterhead.objects.filter(school=school).first() or Letterhead(school=school)
    return {
        "name": {"en": school.name, "my": head.name_my or school.name},
        "address": {"en": head.address_en, "my": head.address_my or head.address_en},
        "phone": head.phone,
    }


class FinanceSettings(Approvable):
    """Settings are versioned: the newest approved row whose effective date has arrived is in force."""

    effective_from = models.DateField()
    rounding = models.PositiveSmallIntegerField(default=1, choices=[(1, "1"), (10, "10"), (50, "50"), (100, "100")])
    invoice_prefix = models.CharField(max_length=6, default="INV")
    receipt_prefix = models.CharField(max_length=6, default="REC")
    receipt_note_en = models.CharField(max_length=200, blank=True)
    receipt_note_my = models.CharField(max_length=200, blank=True)
    # Up to these limits a finance manager may approve. Above them only the school admin can.
    discount_percent_limit = models.DecimalField(max_digits=5, decimal_places=2, default=25)
    discount_amount_limit = money(default=100000)
    refund_limit = money(default=100000)
    expense_limit = money(default=500000)

    class Meta:
        ordering = ["-effective_from", "-id"]

    def __str__(self):
        return f"Settings from {self.effective_from}"


class Sequence(models.Model):
    school = models.ForeignKey("schools.School", models.PROTECT, related_name="+")
    key = models.CharField(max_length=20)
    year = models.PositiveSmallIntegerField()
    last = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["school", "key", "year"], name="one_sequence_per_year")]


class FiscalPeriod(SchoolOwned):
    start = models.DateField()
    end = models.DateField()
    is_year_end = models.BooleanField(default=False)
    status = models.CharField(max_length=8, default="open", editable=False)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, models.PROTECT, related_name="+", null=True, blank=True, editable=False
    )
    closed_at = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ["start"]
        constraints = [
            models.UniqueConstraint(fields=["school", "start"], name="period_start_once"),
            models.CheckConstraint(condition=Q(end__gte=F("start")), name="period_end_after_start"),
        ]

    def __str__(self):
        return f"{self.start} to {self.end}"


class Account(Named, SchoolOwned):
    TYPES = [(t, t) for t in ("asset", "liability", "equity", "income", "expense")]
    code = models.CharField(max_length=8)
    type = models.CharField(max_length=10, choices=TYPES)

    class Meta:
        ordering = ["code"]
        constraints = [models.UniqueConstraint(fields=["school", "code"], name="account_code_per_school")]


class MoneyAccount(Named, SchoolOwned):
    """A cash drawer, bank account or mobile wallet. It is also the list of payment methods."""

    CASH, BANK, WALLET = "cash", "bank", "wallet"
    kind = models.CharField(max_length=8, choices=[(CASH, "Cash"), (BANK, "Bank"), (WALLET, "Wallet")])
    number = models.CharField(max_length=60, blank=True)
    # The picture that families scan to pay, such as the KBZPay or MMQR code of the school.
    qr = models.FileField(upload_to="qr/%Y/%m", blank=True)
    ledger = models.OneToOneField(Account, models.PROTECT, related_name="money_account", editable=False)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["ledger__code"]


class JournalEntry(Permanent, Approvable):
    """Entries from other screens are posted at once. Manual entries wait for a second person."""

    POSTED = "posted"
    number = models.CharField(max_length=24, blank=True, editable=False)
    date = models.DateField()
    memo = models.CharField(max_length=250)
    source_type = models.CharField(max_length=24, default="manual", editable=False)
    source_id = models.PositiveBigIntegerField(null=True, editable=False)
    reversal_of = models.OneToOneField("self", models.PROTECT, null=True, related_name="reversed_by", editable=False)

    class Meta:
        ordering = ["-date", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["school", "number"], condition=~Q(number=""), name="journal_number_once")
        ]

    def __str__(self):
        return self.number or self.memo


class JournalLine(Permanent):
    entry = models.ForeignKey(JournalEntry, models.PROTECT, related_name="lines")
    account = models.ForeignKey(Account, models.PROTECT, related_name="lines")
    debit = money()
    credit = money()

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(debit__gt=0, credit=0) | Q(debit=0, credit__gt=0), name="line_is_debit_or_credit"
            )
        ]


# ---------- Fees and billing ----------


class FeeCategory(Named, SchoolOwned):
    KINDS = [(k, k) for k in ("admission", "tuition", "hostel", "transport", "other")]
    kind = models.CharField(max_length=10, choices=KINDS)
    income_account = models.ForeignKey(Account, models.PROTECT, related_name="+")
    one_time = models.BooleanField(default=False)
    optional = models.BooleanField(default=False)

    class Meta:
        ordering = ["id"]


class StudentFeeOption(SchoolOwned):
    """Optional fees (hostel, transport) are billed only to students who chose them."""

    student = models.ForeignKey("students.Student", models.PROTECT, related_name="fee_options")
    category = models.ForeignKey(FeeCategory, models.PROTECT, related_name="+")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["student", "category"], name="fee_option_once")]


class FeeStructure(Approvable):
    PUBLISHED = "published"
    academic_year = models.ForeignKey("academics.AcademicYear", models.PROTECT, related_name="+")
    grade = models.ForeignKey("academics.Grade", models.PROTECT, related_name="+")
    branch = models.ForeignKey("academics.Branch", models.PROTECT, related_name="+", null=True, blank=True)
    effective_from = models.DateField()
    late_fee = money()
    grace_days = models.PositiveSmallIntegerField(default=7)

    class Meta:
        ordering = ["-academic_year__start", "grade__order", "-id"]

    @property
    def name_en(self):
        return f"{self.grade.name_en}, {self.academic_year.name_en}"

    @property
    def name_my(self):
        return f"{self.grade.name_my}၊ {self.academic_year.name_my}"

    def __str__(self):
        return self.name_en


class FeeItem(models.Model):
    structure = models.ForeignKey(FeeStructure, models.CASCADE, related_name="items")
    category = models.ForeignKey(FeeCategory, models.PROTECT, related_name="+")
    amount = money()

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["structure", "category"], name="fee_item_once"),
            positive("fee_item_positive"),
        ]


class Installment(models.Model):
    structure = models.ForeignKey(FeeStructure, models.CASCADE, related_name="installments")
    order = models.PositiveSmallIntegerField()
    percent = models.DecimalField(max_digits=5, decimal_places=2)
    due_date = models.DateField()

    class Meta:
        ordering = ["order"]
        constraints = [models.UniqueConstraint(fields=["structure", "order"], name="installment_order_once")]


class Invoice(Permanent, SchoolOwned):
    number = models.CharField(max_length=24)
    student = models.ForeignKey("students.Student", models.PROTECT, related_name="invoices")
    installment = models.ForeignKey(Installment, models.PROTECT, null=True, related_name="invoices")
    issue_date = models.DateField()
    due_date = models.DateField()
    original_due_date = models.DateField()
    total = money()
    credited = money()
    paid = money()
    # Kept equal to total - credited - paid by the check constraint below.
    balance = money()

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["school", "number"], name="invoice_number_once"),
            models.UniqueConstraint(
                fields=["student", "installment"], condition=Q(installment__isnull=False), name="installment_billed_once"
            ),
            models.CheckConstraint(condition=Q(balance=F("total") - F("credited") - F("paid")), name="invoice_adds_up"),
            models.CheckConstraint(condition=Q(balance__gte=0, paid__gte=0, credited__gte=0), name="invoice_not_negative"),
        ]

    def __str__(self):
        return self.number


class InvoiceLine(Permanent):
    CHARGE, DISCOUNT, LATE = "charge", "discount", "late_fee"
    invoice = models.ForeignKey(Invoice, models.PROTECT, related_name="lines")
    kind = models.CharField(max_length=10, default=CHARGE)
    category = models.ForeignKey(FeeCategory, models.PROTECT, null=True, related_name="+")
    text_en = models.CharField(max_length=160)
    text_my = models.CharField(max_length=160)
    amount = money()

    class Meta:
        ordering = ["id"]


class CreditNote(Permanent, SchoolOwned):
    number = models.CharField(max_length=24)
    invoice = models.ForeignKey(Invoice, models.PROTECT, related_name="credit_notes")
    date = models.DateField()
    amount = money()
    reason = models.CharField(max_length=250)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["school", "number"], name="credit_note_number_once"),
            positive("credit_note_positive"),
        ]

    def __str__(self):
        return self.number


class Payment(Permanent, SchoolOwned):
    PENDING, POSTED, REJECTED, REVERSED = "pending", "posted", "rejected", "reversed"
    number = models.CharField(max_length=24, blank=True, editable=False)
    student = models.ForeignKey("students.Student", models.PROTECT, related_name="payments")
    account = models.ForeignKey(MoneyAccount, models.PROTECT, related_name="+")
    date = models.DateField()
    amount = money()
    reference = models.CharField(max_length=80, blank=True)
    evidence = models.FileField(upload_to="evidence/%Y/%m", blank=True)
    status = models.CharField(max_length=10, default=PENDING, editable=False)
    # Which invoices the cashier chose, kept until a transfer is verified.
    requested = models.JSONField(default=list, blank=True, editable=False)
    # Money received but not yet used for an invoice.
    unallocated = money(editable=False)
    refunded = money(editable=False)
    # Sent by the browser once per form, so a double click cannot create two receipts.
    request_key = models.UUIDField()
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, models.PROTECT, related_name="+", null=True, blank=True, editable=False
    )
    verified_at = models.DateTimeField(null=True, blank=True, editable=False)
    note = models.CharField(max_length=250, blank=True, editable=False)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["school", "number"], condition=~Q(number=""), name="receipt_number_once"),
            models.UniqueConstraint(fields=["school", "request_key"], name="payment_request_once"),
            models.UniqueConstraint(
                fields=["account", "reference"],
                condition=~Q(reference="") & Q(status__in=["pending", "posted"]),
                name="transfer_reference_once",
            ),
            positive("payment_positive"),
            models.CheckConstraint(condition=Q(unallocated__gte=0, refunded__gte=0), name="payment_not_negative"),
        ]

    def __str__(self):
        return self.number or f"{self.reference or self.pk}"


class Allocation(models.Model):
    payment = models.ForeignKey(Payment, models.PROTECT, related_name="allocations")
    invoice = models.ForeignKey(Invoice, models.PROTECT, related_name="allocations")
    amount = money()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["payment", "invoice"], name="allocation_once"),
            positive("allocation_positive"),
        ]


class Extension(Approvable):
    invoice = models.ForeignKey(Invoice, models.PROTECT, related_name="extensions")
    new_due_date = models.DateField()
    reason = models.CharField(max_length=250)

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return f"{self.invoice} to {self.new_due_date}"


class FollowUp(SchoolOwned):
    """A note about a call or visit, or a reminder that was put in the guardian's message list."""

    invoice = models.ForeignKey(Invoice, models.PROTECT, related_name="follow_ups")
    kind = models.CharField(max_length=10, default="note", editable=False)
    note = models.CharField(max_length=250)

    class Meta:
        ordering = ["-id"]


class Notification(SchoolOwned):
    """Outbox for guardians. The Parents portal reads it; no SMS or email is sent from here."""

    guardian = models.ForeignKey("students.Guardian", models.PROTECT, related_name="notifications")
    student = models.ForeignKey("students.Student", models.PROTECT, related_name="+")
    text_en = models.CharField(max_length=300)
    text_my = models.CharField(max_length=300)

    class Meta:
        ordering = ["-id"]


class Concession(Approvable):
    KINDS = [(k, k) for k in ("scholarship", "sibling", "waiver", "other")]
    student = models.ForeignKey("students.Student", models.PROTECT, related_name="concessions")
    kind = models.CharField(max_length=12, choices=KINDS)
    category = models.ForeignKey(FeeCategory, models.PROTECT, null=True, blank=True, related_name="+")
    # With an invoice it is a one-time adjustment. Without one it applies to every new invoice in its dates.
    invoice = models.ForeignKey(Invoice, models.PROTECT, null=True, blank=True, related_name="+")
    percent = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    amount = money(null=True, blank=True, default=None)
    starts = models.DateField()
    ends = models.DateField()
    reason = models.CharField(max_length=250)
    evidence = models.FileField(upload_to="evidence/%Y/%m", blank=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return f"{self.kind}: {self.student}"


class Correction(Approvable):
    REFUND, CREDIT, REVERSAL = "refund", "credit_note", "reversal"
    DONE = "done"
    kind = models.CharField(max_length=12, choices=[(k, k) for k in (REFUND, CREDIT, REVERSAL)])
    payment = models.ForeignKey(Payment, models.PROTECT, null=True, blank=True, related_name="corrections")
    invoice = models.ForeignKey(Invoice, models.PROTECT, null=True, blank=True, related_name="corrections")
    amount = money()
    reason = models.CharField(max_length=250)
    paid_from = models.ForeignKey(MoneyAccount, models.PROTECT, null=True, blank=True, related_name="+", editable=False)
    paid_on = models.DateField(null=True, blank=True, editable=False)
    reference = models.CharField(max_length=80, blank=True, editable=False)
    evidence = models.FileField(upload_to="evidence/%Y/%m", blank=True, editable=False)

    class Meta:
        ordering = ["-id"]
        constraints = [positive("correction_positive")]

    def __str__(self):
        return f"{self.kind} {self.payment or self.invoice}"


# ---------- Expenses, payroll and budgets ----------


class Supplier(Named, SchoolOwned):
    phone = models.CharField(max_length=40, blank=True)

    class Meta:
        ordering = ["name_en"]


class ExpenseCategory(Named, SchoolOwned):
    account = models.ForeignKey(Account, models.PROTECT, related_name="+")

    class Meta:
        ordering = ["id"]


class Expense(Approvable):
    PAID = "paid"
    KINDS = [(k, k) for k in ("purchase", "expense", "petty_cash")]
    number = models.CharField(max_length=24, editable=False)
    kind = models.CharField(max_length=12, choices=KINDS)
    category = models.ForeignKey(ExpenseCategory, models.PROTECT, related_name="expenses")
    supplier = models.ForeignKey(Supplier, models.PROTECT, null=True, blank=True, related_name="+")
    date = models.DateField()
    description = models.CharField(max_length=250)
    amount = money()
    evidence = models.FileField(upload_to="evidence/%Y/%m")
    # Tagging an event budget counts the cost there as well as in the annual budget.
    event_budget = models.ForeignKey("Budget", models.PROTECT, null=True, blank=True, related_name="expenses")
    over_budget = models.BooleanField(default=False, editable=False)
    voucher = models.CharField(max_length=24, blank=True, editable=False)
    paid_from = models.ForeignKey(MoneyAccount, models.PROTECT, null=True, blank=True, related_name="+", editable=False)
    paid_on = models.DateField(null=True, blank=True, editable=False)
    reference = models.CharField(max_length=80, blank=True, editable=False)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["school", "number"], name="expense_number_once"),
            positive("expense_positive"),
        ]

    def __str__(self):
        return self.number


class SalaryProfile(SchoolOwned):
    staff = models.OneToOneField("faculty.Staff", models.PROTECT, related_name="salary")
    base = money()
    allowance = money()
    # Fixed monthly deduction, for example social security. Rules must be confirmed locally.
    deduction = money()

    class Meta:
        ordering = ["staff__code"]


class SalaryAdvance(Approvable):
    PAID = "paid"
    staff = models.ForeignKey("faculty.Staff", models.PROTECT, related_name="advances")
    amount = money()
    monthly = money()
    remaining = money(editable=False)
    reason = models.CharField(max_length=250)
    paid_from = models.ForeignKey(MoneyAccount, models.PROTECT, null=True, blank=True, related_name="+", editable=False)
    paid_on = models.DateField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ["-id"]
        constraints = [
            positive("advance_positive"),
            models.CheckConstraint(condition=Q(remaining__gte=0), name="advance_not_negative"),
        ]

    def __str__(self):
        return f"{self.staff}: {self.amount}"


class PayrollRun(Approvable):
    PAID = "paid"
    month = models.DateField(help_text="First day of the month")
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, models.PROTECT, related_name="+", null=True, blank=True, editable=False
    )
    gross = money(editable=False)
    net = money(editable=False)
    paid_from = models.ForeignKey(MoneyAccount, models.PROTECT, null=True, blank=True, related_name="+", editable=False)
    paid_on = models.DateField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ["-month", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["school", "month"], condition=~Q(status="rejected"), name="one_live_payroll_per_month"
            )
        ]

    def __str__(self):
        return f"Payroll {self.month:%Y-%m}"


class PayrollItem(models.Model):
    run = models.ForeignKey(PayrollRun, models.PROTECT, related_name="items")
    staff = models.ForeignKey("faculty.Staff", models.PROTECT, related_name="+")
    base = money()
    allowance = money()
    extra = money()
    working_days = models.PositiveSmallIntegerField(null=True)
    unpaid_days = models.DecimalField(max_digits=4, decimal_places=1, default=0)
    absence_cut = money()
    deduction = money()
    advance_cut = money()
    gross = money()
    net = money()
    note = models.CharField(max_length=250, blank=True)

    class Meta:
        ordering = ["staff__code"]
        constraints = [models.UniqueConstraint(fields=["run", "staff"], name="staff_once_per_payroll")]


class Budget(Approvable):
    REPLACED = "replaced"
    KINDS = [(k, k) for k in ("annual", "term", "event")]
    name_en = models.CharField(max_length=120)
    name_my = models.CharField(max_length=120)
    kind = models.CharField(max_length=8, choices=KINDS)
    start = models.DateField()
    end = models.DateField()
    revises = models.ForeignKey("self", models.PROTECT, null=True, blank=True, related_name="revisions")

    class Meta:
        ordering = ["-start", "-id"]

    def __str__(self):
        return self.name_en


class BudgetLine(models.Model):
    budget = models.ForeignKey(Budget, models.CASCADE, related_name="lines")
    category = models.ForeignKey(ExpenseCategory, models.PROTECT, related_name="+")
    amount = money()

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["budget", "category"], name="budget_category_once"),
            positive("budget_line_positive"),
        ]


# ---------- Reconciliation ----------


class Reconciliation(Approvable):
    account = models.ForeignKey(MoneyAccount, models.PROTECT, related_name="reconciliations")
    date = models.DateField()
    counted = money(help_text="Counted cash, or the closing balance on the statement")
    expected = money(editable=False)
    difference = money(editable=False)
    note = models.CharField(max_length=400, blank=True)

    class Meta:
        ordering = ["-date", "-id"]

    def __str__(self):
        return f"{self.account} {self.date}"


class StatementLine(SchoolOwned):
    account = models.ForeignKey(MoneyAccount, models.PROTECT, related_name="statement_lines")
    date = models.DateField()
    text = models.CharField(max_length=250)
    amount = money(help_text="Positive for money in, negative for money out")
    # Same date, text and amount can happen twice in one file; the count keeps re-imports from duplicating.
    occurrence = models.PositiveSmallIntegerField(default=1)
    match = models.OneToOneField(JournalLine, models.PROTECT, null=True, blank=True, related_name="statement_line")

    class Meta:
        ordering = ["-date", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["account", "date", "text", "amount", "occurrence"], name="statement_line_once")
        ]
