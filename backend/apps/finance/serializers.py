import json
import uuid
from decimal import Decimal

from django.conf import settings as django_settings
from django.db.models import FileField
from django.utils import timezone
from rest_framework import serializers

from apps.academics.models import AcademicYear, Grade
from apps.finance.api_base import SchoolRef, SchoolSerializer
from apps.finance.errors import fail
from apps.students.models import Student

from . import approvals
from .access import CASHIER, OFFICE, position
from .ledger import settings_for
from .models import (
    ZERO, Account, Budget, BudgetLine, Concession, Correction, Expense, ExpenseCategory, Extension, FeeCategory, FeeItem,
    FeeStructure, FinanceSettings, FiscalPeriod, FollowUp, Installment, Invoice, InvoiceLine, JournalEntry, JournalLine,
    MoneyAccount, Payment, PayrollItem, PayrollRun, Reconciliation, SalaryAdvance, SalaryProfile, StatementLine, Supplier,
)

SIGNATURES = {"pdf": (b"%PDF",), "png": (b"\x89PNG",), "jpg": (b"\xff\xd8\xff",), "jpeg": (b"\xff\xd8\xff",)}


class EvidenceField(serializers.FileField):
    """A PDF or photo up to 5 MB. The content is checked, and the stored name is random."""

    def to_internal_value(self, data):
        file = super().to_internal_value(data)
        extension = file.name.rsplit(".", 1)[-1].lower()
        start = file.read(8)
        file.seek(0)
        if not start.startswith(SIGNATURES.get(extension, (b"\0\0never",))):
            fail("Attach a PDF, JPG or PNG file.", "PDF၊ JPG သို့မဟုတ် PNG ဖိုင်ကို တွဲပါ။")
        if file.size > django_settings.MAX_UPLOAD_BYTES:
            fail("The file is larger than 5 MB.", "ဖိုင်က 5 MB ထက် ကြီးနေပါသည်။")
        file.name = f"{uuid.uuid4().hex}.{extension}"
        return file

    def to_representation(self, value):
        return bool(value)


SchoolSerializer.serializer_field_mapping = {
    **serializers.ModelSerializer.serializer_field_mapping,
    FileField: EvidenceField,
}


class JsonList(serializers.Field):
    """Lets a list travel inside a multipart form next to a file."""

    def __init__(self, child, **kw):
        super().__init__(**kw)
        self.child = child

    def to_internal_value(self, data):
        if isinstance(data, str):
            try:
                data = json.loads(data or "[]")
            except ValueError:
                raise serializers.ValidationError("Invalid list")
        return self.child.run_validation(data)

    def bind(self, field_name, parent):
        super().bind(field_name, parent)
        self.child.bind("", self)


class ApprovableSerializer(SchoolSerializer):
    """Adds who asked, who decided, and whether the current user may decide."""

    approval = serializers.SerializerMethodField()

    def get_approval(self, item) -> dict:
        request = self.context["request"]
        if not hasattr(request, "_limits"):
            request._limits = settings_for(request.user.school)
        person = lambda u: u and {"en": u.full_name, "my": u.full_name}  # noqa: E731
        return {
            "kind": approvals.KIND_OF[type(item)],
            "by": person(item.created_by), "at": item.created_at, "decided_by": person(item.decided_by),
            "decided_at": item.decided_at, "note": item.decision_note,
            "own": approvals.is_own(item, request.user),
            "needs": approvals.needed_role(item, request._limits) if item.status == "submitted" else None,
            "can_decide": approvals.can_decide(item, request.user, request._limits),
        }


BASE = ("id", "created_at")
APPROVAL = BASE + ("status", "approval")


class StudentSerializer(SchoolSerializer):
    guardian_phone = serializers.CharField(source="guardian.phone", read_only=True)

    class Meta:
        model = Student
        fields = ("id", "code", "name_en", "name_my", "grade", "section", "branch", "guardian", "guardian_phone")


class SettingsSerializer(ApprovableSerializer):
    class Meta:
        model = FinanceSettings
        exclude = ("school", "created_by", "decided_by", "decided_at", "decision_note")

    def validate(self, data):
        if data["effective_from"] < timezone.localdate():
            fail("Choose today or a later date.", "ယနေ့ သို့မဟုတ် နောက်ပိုင်းရက်ကို ရွေးပါ။")
        if data.get("invoice_prefix", "INV") == data.get("receipt_prefix", "REC"):
            fail("Invoices and receipts need different prefixes.", "ငွေတောင်းခံလွှာနှင့် ပြေစာ ရှေ့စာလုံး မတူရပါ။")
        for name in ("invoice_prefix", "receipt_prefix"):
            if data.get(name) and (not data[name].isalnum() or data[name].upper() in ("CN", "JV", "PV", "EXP")):
                fail("Use other letters for the prefix.", "ရှေ့စာလုံးအတွက် အခြားစာလုံးများကို သုံးပါ။")
        return data


class PeriodSerializer(SchoolSerializer):
    class Meta:
        model = FiscalPeriod
        fields = BASE + ("start", "end", "is_year_end", "status", "closed_by", "closed_at")
        read_only_fields = fields


class AccountSerializer(SchoolSerializer):
    class Meta:
        model = Account
        fields = ("id", "code", "name_en", "name_my", "type")

    def validate_code(self, value):
        if not (value.isdigit() and len(value) == 4):
            fail("The code must be 4 digits.", "ကုဒ်က ဂဏန်း ၄ လုံး ဖြစ်ရပါမည်။")
        if value.startswith("10"):
            fail("Codes from 1000 to 1099 are kept for cash and bank accounts.", "ကုဒ် ၁၀၀၀ မှ ၁၀၉၉ ကို ငွေသား/ဘဏ်စာရင်းများအတွက် သီးသန့်ထားပါသည်။")
        if Account.objects.filter(school=self.context["request"].user.school, code=value).exists():
            fail("This code is already used.", "ဤကုဒ်ကို သုံးပြီးသားပါ။")
        return value


class MoneyAccountSerializer(SchoolSerializer):
    class Meta:
        model = MoneyAccount
        fields = ("id", "name_en", "name_my", "kind", "number", "qr", "is_active")

    def validate_qr(self, value):
        if value and value.name.endswith(".pdf"):
            fail("Choose a JPG or PNG picture.", "JPG သို့မဟုတ် PNG ပုံကို ရွေးပါ။")
        return value


class FeeCategorySerializer(SchoolSerializer):
    class Meta:
        model = FeeCategory
        fields = ("id", "name_en", "name_my", "kind", "income_account", "one_time", "optional")

    def validate_income_account(self, value):
        if value.type != "income":
            fail("Choose an income account.", "ဝင်ငွေခေါင်းစဉ်ကို ရွေးပါ။")
        return value


class FeeItemSerializer(SchoolSerializer):
    class Meta:
        model = FeeItem
        fields = ("id", "category", "amount")
        extra_kwargs = {"amount": {"min_value": Decimal(1), "required": True}}


class InstallmentSerializer(SchoolSerializer):
    billed = serializers.IntegerField(source="invoices.count", read_only=True)

    class Meta:
        model = Installment
        fields = ("id", "order", "percent", "due_date", "billed")
        read_only_fields = ("order",)
        extra_kwargs = {"percent": {"min_value": Decimal(1), "max_value": Decimal(100)}}


class FeeStructureSerializer(ApprovableSerializer):
    items = FeeItemSerializer(many=True, allow_empty=False)
    installments = InstallmentSerializer(many=True, allow_empty=False)

    class Meta:
        model = FeeStructure
        fields = APPROVAL + (
            "academic_year", "grade", "branch", "effective_from", "late_fee", "grace_days", "items", "installments",
        )
        extra_kwargs = {"late_fee": {"min_value": Decimal(0)}}

    def validate(self, data):
        if sum(i["percent"] for i in data["installments"]) != 100:
            fail("The installments must add up to 100%.", "အရစ်ကျများ ပေါင်းလဒ် ၁၀၀% ဖြစ်ရပါမည်။")
        dates = [i["due_date"] for i in data["installments"]]
        if dates != sorted(set(dates)):
            fail("Put the installments in date order.", "အရစ်ကျများကို ရက်စွဲအစဉ်လိုက် ထည့်ပါ။")
        if len({i["category"] for i in data["items"]}) != len(data["items"]):
            fail("Each fee can be added once.", "ကြေးတစ်မျိုးကို တစ်ကြိမ်သာ ထည့်နိုင်ပါသည်။")
        return data

    def create(self, data):
        items, parts = data.pop("items"), data.pop("installments")
        structure = FeeStructure.objects.create(**data)
        FeeItem.objects.bulk_create(FeeItem(structure=structure, **i) for i in items)
        Installment.objects.bulk_create(Installment(structure=structure, order=n, **p) for n, p in enumerate(parts, 1))
        return structure


class InvoiceLineSerializer(SchoolSerializer):
    class Meta:
        model = InvoiceLine
        fields = ("id", "kind", "text_en", "text_my", "amount")


class InvoiceSerializer(SchoolSerializer):
    student = StudentSerializer(read_only=True)
    state = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = BASE + (
            "number", "student", "issue_date", "due_date", "original_due_date", "total", "credited", "paid", "balance", "state",
        )

    def get_state(self, invoice) -> str:
        if invoice.balance == 0:
            return "paid" if invoice.paid else "credited"
        if invoice.due_date < timezone.localdate():
            return "overdue"
        return "partial" if invoice.paid else "open"


class FollowUpSerializer(SchoolSerializer):
    class Meta:
        model = FollowUp
        fields = BASE + ("kind", "note", "created_by")
        read_only_fields = ("kind", "created_by")


class InvoiceDetailSerializer(InvoiceSerializer):
    lines = InvoiceLineSerializer(many=True)
    credits = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    follow_ups = FollowUpSerializer(many=True)
    part = serializers.SerializerMethodField()

    class Meta(InvoiceSerializer.Meta):
        fields = InvoiceSerializer.Meta.fields + ("lines", "credits", "payments", "follow_ups", "part", "created_by")

    def get_part(self, invoice) -> dict | None:
        """Which payment of the school year this is, and the late fee rule to print on the invoice."""
        part = invoice.installment
        if part is None:
            return None
        structure = part.structure
        return {
            "order": part.order, "count": structure.installments.count(), "late_fee": structure.late_fee, "grace_days": structure.grace_days,
            "year": {"en": structure.academic_year.name_en, "my": structure.academic_year.name_my},
        }

    def get_credits(self, invoice) -> list:
        return list(invoice.credit_notes.order_by("id").values("number", "date", "amount", "reason"))

    def get_payments(self, invoice) -> list:
        return [
            {"id": a.payment_id, "number": a.payment.number, "date": a.payment.date, "amount": a.amount}
            for a in invoice.allocations.select_related("payment").order_by("id")
        ]


class PaymentSerializer(SchoolSerializer):
    student = StudentSerializer(read_only=True)
    account_kind = serializers.CharField(source="account.kind", read_only=True)
    allocations = serializers.SerializerMethodField()
    can_verify = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = BASE + (
            "number", "student", "account", "account_kind", "date", "amount", "reference", "evidence", "status", "unallocated",
            "refunded", "note", "created_by", "verified_by", "verified_at", "allocations", "can_verify",
        )

    def get_allocations(self, payment) -> list:
        return [
            {"invoice": a.invoice_id, "number": a.invoice.number, "amount": a.amount, "balance": a.invoice.balance}
            for a in payment.allocations.all()
        ]

    def get_can_verify(self, payment) -> bool:
        user = self.context["request"].user
        return payment.status == "pending" and payment.created_by_id != user.pk and position(user) in OFFICE


class AllocationInput(serializers.Serializer):
    invoice = SchoolRef(queryset=Invoice.objects.all())
    amount = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal(1))


class PaymentInput(serializers.Serializer):
    student = SchoolRef(queryset=Student.objects.all())
    account = SchoolRef(queryset=MoneyAccount.objects.all())
    date = serializers.DateField()
    amount = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal(1))
    reference = serializers.CharField(max_length=80, required=False, allow_blank=True)
    evidence = EvidenceField(required=False)
    request_key = serializers.UUIDField()
    requested = JsonList(AllocationInput(many=True), required=False)


class PayoutInput(serializers.Serializer):
    account = SchoolRef(queryset=MoneyAccount.objects.all())
    date = serializers.DateField()
    reference = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")


class RefundPayoutInput(PayoutInput):
    evidence = EvidenceField(required=False)


class NoteInput(serializers.Serializer):
    note = serializers.CharField(max_length=250, required=False, allow_blank=True, default="")


class BillingInput(serializers.Serializer):
    installment = serializers.PrimaryKeyRelatedField(queryset=Installment.objects.select_related("structure__school"))
    date = serializers.DateField()
    students = serializers.ListField(child=serializers.IntegerField(), required=False, max_length=5000)
    preview = serializers.BooleanField(default=False)

    def validate_installment(self, value):
        if value.structure.school_id != self.context["request"].user.school_id:
            raise serializers.ValidationError("Not found", code="does_not_exist")
        return value


class ChargeInput(serializers.Serializer):
    student = SchoolRef(queryset=Student.objects.all())
    category = SchoolRef(queryset=FeeCategory.objects.all())
    amount = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal(1))
    date = serializers.DateField()
    due_date = serializers.DateField()
    text = serializers.CharField(max_length=160, required=False, allow_blank=True, default="")


class ExtensionSerializer(ApprovableSerializer):
    student = StudentSerializer(source="invoice.student", read_only=True)
    old_due_date = serializers.DateField(source="invoice.original_due_date", read_only=True)

    class Meta:
        model = Extension
        fields = APPROVAL + ("invoice", "student", "old_due_date", "new_due_date", "reason")

    def validate(self, data):
        invoice = data["invoice"]
        if not invoice.balance:
            fail("This invoice is already paid.", "ဤငွေတောင်းခံလွှာကို ပေးချေပြီးပါပြီ။")
        if data["new_due_date"] <= max(invoice.due_date, timezone.localdate()):
            fail("The new date must be later than today and the current due date.", "ရက်အသစ်က ယနေ့နှင့် လက်ရှိနောက်ဆုံးရက်ထက် နောက်ကျရပါမည်။")
        if invoice.extensions.filter(status="submitted").exists():
            fail("An extension for this invoice is already waiting.", "ဤငွေတောင်းခံလွှာအတွက် ရက်တိုးတောင်းခံမှု စောင့်ဆိုင်းနေဆဲပါ။")
        return data


class ConcessionSerializer(ApprovableSerializer):
    class Meta:
        model = Concession
        fields = APPROVAL + (
            "student", "kind", "category", "invoice", "percent", "amount", "starts", "ends", "reason", "evidence",
        )
        extra_kwargs = {
            "percent": {"min_value": Decimal("0.01"), "max_value": Decimal(100)}, "amount": {"min_value": Decimal(1)}, "evidence": {"required": False},
        }

    def validate(self, data):
        if (data.get("percent") is None) == (data.get("amount") is None):
            fail("Enter a percentage or an amount, not both.", "ရာခိုင်နှုန်း သို့မဟုတ် ပမာဏ တစ်ခုသာ ထည့်ပါ။")
        if data["ends"] < data["starts"]:
            fail("The end date is before the start date.", "ကုန်ဆုံးရက်က စတင်ရက်ထက် စောနေပါသည်။")
        if data.get("invoice") and data["invoice"].student_id != data["student"].pk:
            fail("An invoice belongs to another student.", "ငွေတောင်းခံလွှာက အခြားကျောင်းသား၏ ဖြစ်နေပါသည်။")
        return data


class CorrectionSerializer(ApprovableSerializer):
    student = serializers.SerializerMethodField()

    class Meta:
        model = Correction
        fields = APPROVAL + (
            "kind", "payment", "invoice", "student", "amount", "reason", "paid_from", "paid_on", "reference", "evidence",
        )
        read_only_fields = ("paid_from", "paid_on", "reference", "evidence")
        extra_kwargs = {"amount": {"min_value": Decimal(1), "required": False}}

    def get_student(self, item) -> dict | None:
        student = (item.payment or item.invoice).student
        return {"id": student.pk, "code": student.code, "en": student.name_en, "my": student.name_my}

    def validate(self, data):
        from .billing import check_correction

        return check_correction(data)


class SupplierSerializer(SchoolSerializer):
    class Meta:
        model = Supplier
        fields = ("id", "name_en", "name_my", "phone")


class ExpenseCategorySerializer(SchoolSerializer):
    class Meta:
        model = ExpenseCategory
        fields = ("id", "name_en", "name_my", "account")

    def validate_account(self, value):
        if value.type != "expense":
            fail("Choose an expense account.", "စရိတ်ခေါင်းစဉ်ကို ရွေးပါ။")
        return value


class ExpenseSerializer(ApprovableSerializer):
    class Meta:
        model = Expense
        fields = APPROVAL + (
            "number", "kind", "category", "supplier", "date", "description", "amount", "evidence", "event_budget", "over_budget",
            "voucher", "paid_from", "paid_on", "reference",
        )
        read_only_fields = ("number", "over_budget", "voucher", "paid_from", "paid_on", "reference")
        extra_kwargs = {"amount": {"min_value": Decimal(1), "required": True}}

    def validate_event_budget(self, value):
        if value and (value.kind != "event" or value.status != "approved"):
            fail("Choose an approved event budget.", "ခွင့်ပြုပြီး ပွဲဘတ်ဂျက်ကို ရွေးပါ။")
        return value


class SalaryProfileSerializer(SchoolSerializer):
    position = serializers.SerializerMethodField()

    class Meta:
        model = SalaryProfile
        fields = ("id", "staff", "position", "base", "allowance", "deduction")
        extra_kwargs = {
            "base": {"min_value": Decimal(1), "required": True}, "allowance": {"min_value": Decimal(0)}, "deduction": {"min_value": Decimal(0)},
        }

    def get_position(self, item) -> dict:
        return {"en": item.staff.position_en, "my": item.staff.position_my}

    def validate_staff(self, value):
        if self.instance and value != self.instance.staff:
            fail("The person cannot be changed.", "ဝန်ထမ်းကို ပြောင်း၍ မရပါ။")
        return value


class SalaryAdvanceSerializer(ApprovableSerializer):
    class Meta:
        model = SalaryAdvance
        fields = APPROVAL + ("staff", "amount", "monthly", "remaining", "reason", "paid_from", "paid_on")
        read_only_fields = ("remaining", "paid_from", "paid_on")
        extra_kwargs = {"amount": {"min_value": Decimal(1), "required": True}, "monthly": {"min_value": Decimal(1), "required": True}}

    def validate(self, data):
        if data["monthly"] > data["amount"]:
            fail("The monthly recovery is more than the advance.", "လစဉ်ဖြတ်ငွေက ကြိုတင်လစာထက် များနေပါသည်။")
        return data


class PayrollItemSerializer(SchoolSerializer):
    position = serializers.SerializerMethodField()

    class Meta:
        model = PayrollItem
        exclude = ("run",)
        read_only_fields = (
            "staff", "base", "allowance", "working_days", "unpaid_days", "absence_cut", "gross", "net",
        )
        extra_kwargs = {n: {"min_value": Decimal(0)} for n in ("extra", "deduction", "advance_cut")}

    def get_position(self, item) -> dict:
        return {"en": item.staff.position_en, "my": item.staff.position_my}


class PayrollRunSerializer(ApprovableSerializer):
    staff_count = serializers.IntegerField(source="items.count", read_only=True)

    class Meta:
        model = PayrollRun
        fields = APPROVAL + ("month", "gross", "net", "staff_count", "paid_from", "paid_on")
        read_only_fields = ("paid_from", "paid_on")


class PayrollDetailSerializer(PayrollRunSerializer):
    items = PayrollItemSerializer(many=True, read_only=True)

    class Meta(PayrollRunSerializer.Meta):
        fields = PayrollRunSerializer.Meta.fields + ("items",)


class BudgetLineSerializer(SchoolSerializer):
    class Meta:
        model = BudgetLine
        fields = ("id", "category", "amount")
        extra_kwargs = {"amount": {"min_value": Decimal(1), "required": True}}


class BudgetSerializer(ApprovableSerializer):
    lines = BudgetLineSerializer(many=True, allow_empty=False)
    usage = serializers.SerializerMethodField()

    class Meta:
        model = Budget
        fields = APPROVAL + ("name_en", "name_my", "kind", "start", "end", "revises", "lines", "usage")

    def get_usage(self, budget) -> list:
        from .operations import budget_usage

        return budget_usage(budget)

    def validate(self, data):
        if data["end"] < data["start"]:
            fail("The end date is before the start date.", "ကုန်ဆုံးရက်က စတင်ရက်ထက် စောနေပါသည်။")
        if len({l["category"] for l in data["lines"]}) != len(data["lines"]):
            fail("Each category can be added once.", "အမျိုးအစားတစ်ခုကို တစ်ကြိမ်သာ ထည့်နိုင်ပါသည်။")
        old = data.get("revises")
        if old and (old.status != "approved" or old.kind != data["kind"]):
            fail("Only an approved budget of the same type can be revised.", "အမျိုးအစားတူ ခွင့်ပြုပြီး ဘတ်ဂျက်ကိုသာ ပြင်ဆင်နိုင်ပါသည်။")
        return data

    def create(self, data):
        lines = data.pop("lines")
        budget = Budget.objects.create(**data)
        BudgetLine.objects.bulk_create(BudgetLine(budget=budget, **l) for l in lines)
        return budget


class ReconciliationSerializer(ApprovableSerializer):
    class Meta:
        model = Reconciliation
        fields = APPROVAL + ("account", "date", "counted", "expected", "difference", "note")
        read_only_fields = ("expected", "difference")
        extra_kwargs = {"counted": {"required": True}}


class StatementLineSerializer(SchoolSerializer):
    matched = serializers.SerializerMethodField()

    class Meta:
        model = StatementLine
        fields = ("id", "account", "date", "text", "amount", "matched")

    def get_matched(self, line) -> dict | None:
        return line.match and {"number": line.match.entry.number, "memo": line.match.entry.memo, "date": line.match.entry.date}


class JournalLineSerializer(SchoolSerializer):
    class Meta:
        model = JournalLine
        fields = ("id", "account", "debit", "credit")
        extra_kwargs = {"debit": {"min_value": Decimal(0)}, "credit": {"min_value": Decimal(0)}}


class JournalSerializer(ApprovableSerializer):
    lines = JournalLineSerializer(many=True, allow_empty=False)
    reversed = serializers.SerializerMethodField()

    class Meta:
        model = JournalEntry
        fields = APPROVAL + ("number", "date", "memo", "source_type", "lines", "reversed")
        read_only_fields = ("number", "source_type")

    def get_reversed(self, entry) -> bool:
        return hasattr(entry, "reversed_by")


class RefSerializer(serializers.Serializer):
    """Short lists for form choices."""

    def to_representation(self, item):
        return SchoolRef(read_only=True).to_representation(item)


def lookups(user):
    school = user.school_id
    refs = lambda qs: RefSerializer(qs, many=True).data  # noqa: E731
    accounts = MoneyAccount.objects.filter(school=school)
    current = settings_for(user.school)
    out = {
        "receipt_note": {"en": current.receipt_note_en, "my": current.receipt_note_my},
        "years": [
            {**RefSerializer(y).data, "start": y.start, "end": y.end} for y in AcademicYear.objects.filter(school=school).order_by("-start")
        ],
        "grades": refs(Grade.objects.filter(school=school)),
        "branches": refs(user.school.branches.order_by("id")),
        "fee_categories": [
            {**RefSerializer(c).data, "kind": c.kind, "one_time": c.one_time, "optional": c.optional}
            for c in FeeCategory.objects.filter(school=school)
        ],
        "money_accounts": [{**RefSerializer(a).data, "kind": a.kind, "is_active": a.is_active, "number": a.number, "qr": bool(a.qr)} for a in accounts],
        "expense_categories": refs(ExpenseCategory.objects.filter(school=school)),
        "suppliers": refs(Supplier.objects.filter(school=school)),
        "event_budgets": refs(Budget.objects.filter(school=school, kind="event", status="approved")),
        "accounts": [],
        "staff": [],
    }
    if position(user) != CASHIER:
        from apps.faculty.models import Staff

        out["accounts"] = [
            {**RefSerializer(a).data, "type": a.type} for a in Account.objects.filter(school=school)
        ]
        out["staff"] = refs(Staff.objects.filter(school=school, is_active=True))
    return out


def student_account(student):
    payments = Payment.objects.filter(student=student, status="posted")
    return {
        "owed": sum((i.balance for i in student.invoices.filter(balance__gt=0)), ZERO),
        "credit": sum((p.unallocated for p in payments), ZERO),
        "options": [o.category_id for o in student.fee_options.all()],
    }
