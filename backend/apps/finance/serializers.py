import uuid
from decimal import Decimal

from django.conf import settings as django_settings
from django.db.models import FileField
from django.utils import timezone
from rest_framework import serializers

from apps.finance.api_base import SchoolRef, SchoolSerializer
from apps.finance.errors import fail

from . import approvals
from .access import CASHIER, position
from .ledger import settings_for
from .models import (
    Account, Budget, BudgetLine, Expense, ExpenseCategory, FinanceSettings, FiscalPeriod, JournalEntry, JournalLine,
    MoneyAccount, Reconciliation, StatementLine, Supplier,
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


class PayoutInput(serializers.Serializer):
    account = SchoolRef(queryset=MoneyAccount.objects.all())
    date = serializers.DateField()
    reference = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")


class NoteInput(serializers.Serializer):
    note = serializers.CharField(max_length=250, required=False, allow_blank=True, default="")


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
        "money_accounts": [{**RefSerializer(a).data, "kind": a.kind, "is_active": a.is_active, "number": a.number, "qr": bool(a.qr)} for a in accounts],
        "expense_categories": refs(ExpenseCategory.objects.filter(school=school)),
        "suppliers": refs(Supplier.objects.filter(school=school)),
        "event_budgets": refs(Budget.objects.filter(school=school, kind="event", status="approved")),
        "accounts": [],
    }
    if position(user) != CASHIER:
        out["accounts"] = [
            {**RefSerializer(a).data, "type": a.type} for a in Account.objects.filter(school=school)
        ]
    return out
