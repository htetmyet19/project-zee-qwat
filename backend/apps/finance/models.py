from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.finance.base import Named, Permanent, SchoolOwned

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
        constraints = [models.UniqueConstraint(fields=["school", "key", "year"], name="finance_one_sequence_per_year")]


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
            models.UniqueConstraint(fields=["school", "start"], name="finance_period_start_once"),
            models.CheckConstraint(condition=Q(end__gte=F("start")), name="finance_period_end_after_start"),
        ]

    def __str__(self):
        return f"{self.start} to {self.end}"


class Account(Named, SchoolOwned):
    TYPES = [(t, t) for t in ("asset", "liability", "equity", "income", "expense")]
    code = models.CharField(max_length=8)
    type = models.CharField(max_length=10, choices=TYPES)

    class Meta:
        ordering = ["code"]
        constraints = [models.UniqueConstraint(fields=["school", "code"], name="finance_account_code_per_school")]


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
            models.UniqueConstraint(fields=["school", "number"], condition=~Q(number=""), name="finance_journal_number_once")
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
                condition=Q(debit__gt=0, credit=0) | Q(debit=0, credit__gt=0), name="finance_line_is_debit_or_credit"
            )
        ]


# ---------- Expenses and budgets ----------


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
            models.UniqueConstraint(fields=["school", "number"], name="finance_expense_number_once"),
            positive("finance_expense_positive"),
        ]

    def __str__(self):
        return self.number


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
            models.UniqueConstraint(fields=["budget", "category"], name="finance_budget_category_once"),
            positive("finance_budget_line_positive"),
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
            models.UniqueConstraint(fields=["account", "date", "text", "amount", "occurrence"], name="finance_statement_line_once")
        ]
