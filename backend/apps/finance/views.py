import datetime

from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Prefetch
from django.http import FileResponse, Http404, HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers as drf
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from apps.audit.models import AuditLog
from apps.finance.api_base import SchoolViewSet
from apps.finance.errors import fail, handler
from apps.students.models import Student

from . import approvals, billing, ledger, operations, reports, sheets
from . import serializers as s
from .access import DECIDERS, EVERYONE, OFFICE, FinanceAction, FinanceUser, IsParent, OfficeUser, position
from .history import PREFIX, audit
from .models import (
    ZERO, Account, Allocation, Budget, Concession, Correction, Expense, ExpenseCategory, Extension, FeeCategory, FeeStructure,
    FinanceSettings, FiscalPeriod, FollowUp, Invoice, JournalEntry, JournalLine, MoneyAccount, Notification, Payment,
    PayrollItem, PayrollRun, Reconciliation, SalaryAdvance, SalaryProfile, StatementLine, StudentFeeOption, Supplier, letterhead,
)


class BaseView(SchoolViewSet):
    permission_classes = [FinanceAction]
    read_roles = OFFICE
    write_roles = {}

    def valid(self, serializer_class, data=None):
        serializer = serializer_class(data=self.request.data if data is None else data, context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    def list(self, request, *args, **kwargs):
        """?file=xlsx gives the same rows as the screen, with the same search and filters, as an Excel file."""
        name = self.basename
        if request.query_params.get("file") != "xlsx" or name not in sheets.EXPORTS:
            return super().list(request, *args, **kwargs)
        return _excel(request, [(name, self.get_queryset())], name)

    def reply(self, item, status=200):
        return Response(self.get_serializer(self.get_queryset().model._base_manager.get(pk=item.pk)).data, status=status)


class CreateView(BaseView):
    """Saves a record for the user's school. Approvable records start as 'submitted'."""

    @transaction.atomic
    def create(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = self.perform_save(serializer)
        return self.reply(item, 201)

    def perform_save(self, serializer):
        item = serializer.save(school=self.request.user.school, created_by=self.request.user)
        audit(self.request.user, "submit" if hasattr(item, "decided_by") else "create", item)
        return item


# ---------- Students and fees ----------


class StudentView(BaseView):
    queryset = Student.objects.select_related("grade", "branch", "guardian").filter(is_active=True)
    serializer_class = s.StudentSerializer
    read_roles = EVERYONE
    write_roles = {"options": OFFICE}
    search = ("code", "name_en", "name_my", "guardian__name_en", "guardian__name_my", "guardian__phone")
    filters = ("grade", "branch")

    @action(detail=True)
    def account(self, request, pk=None):
        student = self.get_object()
        return Response({**self.get_serializer(student).data, **s.student_account(student)})

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def options(self, request, pk=None):
        student = self.get_object()
        ids = request.data.get("categories")
        if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
            raise drf.ValidationError({"categories": "Send a list of ids."})
        chosen = FeeCategory.objects.filter(school=student.school, optional=True, pk__in=ids)
        student.fee_options.exclude(category__in=chosen).delete()
        for category in chosen:
            StudentFeeOption.objects.get_or_create(
                student=student, category=category, defaults={"school": student.school, "created_by": request.user}
            )
        audit(request.user, "fee_options", student, categories=", ".join(c.name_en for c in chosen) or "none")
        return Response(s.student_account(student))


class FeeCategoryView(CreateView):
    queryset = FeeCategory.objects.select_related("income_account")
    serializer_class = s.FeeCategorySerializer
    write_roles = {"create": DECIDERS}


class FeeStructureView(CreateView):
    queryset = FeeStructure.objects.select_related(
        "academic_year", "grade", "branch", "created_by", "decided_by"
    ).prefetch_related("items__category", "installments")
    serializer_class = s.FeeStructureSerializer
    read_roles = EVERYONE
    write_roles = {"create": OFFICE, "publish": OFFICE}
    filters = ("status", "grade", "academic_year")

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def publish(self, request, pk=None):
        item = ledger.lock(self.get_object())
        if item.status != "approved":
            fail("Only an approved fee structure can be published.", "ခွင့်ပြုပြီးသော ကြေးနှုန်းဇယားကိုသာ ထုတ်ပြန်နိုင်ပါသည်။")
        item.status = FeeStructure.PUBLISHED
        item.save()
        audit(request.user, "publish", item)
        return self.reply(item)


# ---------- Invoices and payments ----------


class InvoiceView(BaseView):
    queryset = Invoice.objects.select_related("student__grade", "student__branch", "student__guardian")
    serializer_class = s.InvoiceSerializer
    read_roles = EVERYONE
    write_roles = {"bill": OFFICE, "charge": OFFICE, "late_fees": OFFICE, "remind": EVERYONE, "follow_up": EVERYONE}
    search = ("number", "student__code", "student__name_en", "student__name_my")
    filters = ("student", "student__grade", "student__branch")

    def get_serializer_class(self):
        return s.InvoiceDetailSerializer if self.action == "retrieve" else self.serializer_class

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "list":
            state, today = self.request.query_params.get("state"), timezone.localdate()
            if state in ("due", "open", "overdue"):
                queryset = queryset.filter(balance__gt=0).order_by("due_date", "id")
            if state == "overdue":
                queryset = queryset.filter(due_date__lt=today)
            elif state == "open":
                queryset = queryset.filter(due_date__gte=today)
            elif state == "paid":
                queryset = queryset.filter(balance=0)
        return queryset

    @action(detail=False, methods=["post"])
    def bill(self, request):
        data = self.valid(s.BillingInput)
        return Response(
            billing.bill_installment(data["installment"], request.user, data["date"], data.get("students"), data["preview"])
        )

    @action(detail=False, methods=["post"])
    def charge(self, request):
        d = self.valid(s.ChargeInput)
        item = billing.charge_once(d["student"], request.user, d["date"], d["due_date"], d["category"], d["amount"], d["text"])
        return self.reply(item, 201)

    @action(detail=False, methods=["post"], url_path="late-fees")
    def late_fees(self, request):
        return Response({"count": billing.add_late_fees(request.user.school, request.user, timezone.localdate())})

    @action(detail=False, methods=["post"])
    def remind(self, request):
        if request.data.get("all_overdue") is True:
            chosen = self.get_queryset().filter(balance__gt=0, due_date__lt=timezone.localdate())
        else:
            ids = request.data.get("invoices")
            if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
                raise drf.ValidationError({"invoices": "Send a list of ids."})
            chosen = self.get_queryset().filter(pk__in=ids)
        return Response({"count": billing.remind(request.user, chosen)})

    @action(detail=True, methods=["post"], url_path="follow-up")
    def follow_up(self, request, pk=None):
        data = self.valid(s.FollowUpSerializer)
        FollowUp.objects.create(school=request.user.school, invoice=self.get_object(), created_by=request.user, **data)
        return Response(s.InvoiceDetailSerializer(self.get_object(), context=self.get_serializer_context()).data, status=201)


class PaymentView(BaseView):
    queryset = Payment.objects.select_related(
        "student__grade", "student__branch", "student__guardian", "account", "created_by", "verified_by"
    ).prefetch_related(Prefetch("allocations", Allocation.objects.select_related("invoice").order_by("id")))
    serializer_class = s.PaymentSerializer
    read_roles = EVERYONE
    # A cashier records transfers; someone with an office role confirms them.
    write_roles = {"create": EVERYONE, "verify": OFFICE, "reject": OFFICE}
    search = ("number", "reference", "student__code", "student__name_en", "student__name_my")
    filters = ("status", "student", "account", "date")

    def create(self, request):
        d = self.valid(s.PaymentInput)
        item = billing.record_payment(
            d["student"], request.user, d["account"], d["date"], d["amount"], d["request_key"], d.get("reference", ""),
            d.get("evidence"), d.get("requested"),
        )
        return self.reply(item, 201)

    @action(detail=True, methods=["post"])
    def verify(self, request, pk=None):
        return self.reply(billing.verify_payment(self.get_object(), request.user, True))

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self.reply(billing.verify_payment(self.get_object(), request.user, False, self.valid(s.NoteInput)["note"]))


class ExtensionView(CreateView):
    queryset = Extension.objects.select_related("invoice__student__grade", "invoice__student__guardian", "created_by", "decided_by")
    serializer_class = s.ExtensionSerializer
    read_roles = EVERYONE
    write_roles = {"create": EVERYONE}
    filters = ("status",)


class ConcessionView(CreateView):
    queryset = Concession.objects.select_related("student", "category", "invoice", "created_by", "decided_by")
    serializer_class = s.ConcessionSerializer
    write_roles = {"create": OFFICE}
    search = ("student__code", "student__name_en", "student__name_my")
    filters = ("status", "student")


class CorrectionView(CreateView):
    queryset = Correction.objects.select_related("payment__student", "invoice__student", "paid_from", "created_by", "decided_by")
    serializer_class = s.CorrectionSerializer
    read_roles = EVERYONE
    write_roles = {"create": EVERYONE, "pay": EVERYONE}
    filters = ("status", "kind")

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        d = self.valid(s.RefundPayoutInput)
        return self.reply(
            billing.pay_refund(self.get_object(), request.user, d["account"], d["date"], d["reference"], d.get("evidence"))
        )


# ---------- Expenses, payroll and budgets ----------


class SupplierView(CreateView):
    queryset = Supplier.objects.all()
    serializer_class = s.SupplierSerializer
    read_roles = EVERYONE
    write_roles = {"create": OFFICE}


class ExpenseCategoryView(CreateView):
    queryset = ExpenseCategory.objects.select_related("account")
    serializer_class = s.ExpenseCategorySerializer
    write_roles = {"create": DECIDERS}


class ExpenseView(CreateView):
    queryset = Expense.objects.select_related("category", "supplier", "event_budget", "paid_from", "created_by", "decided_by")
    serializer_class = s.ExpenseSerializer
    read_roles = EVERYONE
    write_roles = {"create": EVERYONE, "pay": EVERYONE}
    search = ("number", "voucher", "description", "supplier__name_en", "supplier__name_my")
    filters = ("status", "category", "kind")

    def perform_save(self, serializer):
        return operations.create_expense(self.request.user.school, self.request.user, **serializer.validated_data)

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        d = self.valid(s.PayoutInput)
        return self.reply(operations.pay_expense(self.get_object(), request.user, d["account"], d["date"], d["reference"]))


class SalaryProfileView(CreateView):
    queryset = SalaryProfile.objects.select_related("staff")
    serializer_class = s.SalaryProfileSerializer
    write_roles = {"create": OFFICE, "partial_update": OFFICE}

    @transaction.atomic
    def partial_update(self, request, pk=None):
        serializer = self.get_serializer(self.get_object(), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        item = serializer.save()
        audit(request.user, "edit", item, base=item.base, allowance=item.allowance, deduction=item.deduction)
        return self.reply(item)


class SalaryAdvanceView(CreateView):
    queryset = SalaryAdvance.objects.select_related("staff", "paid_from", "created_by", "decided_by")
    serializer_class = s.SalaryAdvanceSerializer
    write_roles = {"create": OFFICE, "pay": OFFICE}

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        d = self.valid(s.PayoutInput)
        return self.reply(operations.pay_advance(self.get_object(), request.user, d["account"], d["date"]))


class PayrollView(BaseView):
    queryset = PayrollRun.objects.select_related("paid_from", "created_by", "decided_by")
    serializer_class = s.PayrollRunSerializer
    write_roles = {name: OFFICE for name in ("create", "refresh", "submit", "pay", "edit_item")}

    def get_serializer_class(self):
        return s.PayrollRunSerializer if self.action == "list" else s.PayrollDetailSerializer

    def create(self, request):
        month = drf.DateField().run_validation(request.data.get("month"))
        return self.reply(operations.create_payroll(request.user.school, request.user, month), 201)

    @action(detail=True, methods=["post"])
    def refresh(self, request, pk=None):
        return self.reply(operations.refresh_payroll(self.get_object(), request.user))

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        return self.reply(operations.submit_payroll(self.get_object(), request.user))

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        d = self.valid(s.PayoutInput)
        return self.reply(operations.pay_payroll(self.get_object(), request.user, d["account"], d["date"]))

    @action(detail=True, methods=["patch"], url_path=r"items/(?P<item>\d+)")
    def edit_item(self, request, pk=None, item=None):
        row = PayrollItem.objects.filter(run=self.get_object(), pk=item).select_related("run__school", "staff").first()
        if row is None:
            raise Http404
        serializer = s.PayrollItemSerializer(row, data=request.data, partial=True, context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        return self.reply(operations.edit_payroll_item(row, request.user, **serializer.validated_data))


class BudgetView(CreateView):
    queryset = Budget.objects.select_related("revises", "created_by", "decided_by").prefetch_related("lines__category")
    serializer_class = s.BudgetSerializer
    write_roles = {"create": OFFICE}
    filters = ("status", "kind")


# ---------- Reconciliation and ledger ----------


class ReconciliationView(CreateView):
    queryset = Reconciliation.objects.select_related("account", "created_by", "decided_by")
    serializer_class = s.ReconciliationSerializer
    read_roles = EVERYONE
    write_roles = {"create": EVERYONE}
    filters = ("account", "status")

    def perform_save(self, serializer):
        account = serializer.validated_data["account"]
        if position(self.request.user) == "cashier" and account.kind != "cash":
            self.permission_denied(self.request)
        return operations.create_reconciliation(self.request.user.school, self.request.user, **serializer.validated_data)

    @action(detail=False)
    def expected(self, request):
        """The book balance on a date, with what is still unmatched, to compare with the count or statement."""
        account = MoneyAccount.objects.filter(school=request.user.school_id, pk=_int(request, "account")).first()
        if account is None:
            raise Http404
        date = _date(request, "date", timezone.localdate())
        book = JournalLine.objects.filter(account=account.ledger, entry__status="posted", entry__date__lte=date, statement_line=None)
        last = account.reconciliations.filter(status="approved").first()
        return Response({
            "expected": ledger.ledger_balance(account.ledger, date), "last": last and last.date,
            "unmatched_book": 0 if account.kind == "cash" else book.count(),
            "unmatched_statement": account.statement_lines.filter(match=None, date__lte=date).count(),
        })


class StatementView(BaseView):
    queryset = StatementLine.objects.select_related("account", "match__entry")
    serializer_class = s.StatementLineSerializer
    write_roles = {"upload": OFFICE, "match": OFFICE}
    filters = ("account",)

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "list" and self.request.query_params.get("open"):
            queryset = queryset.filter(match=None)
        return queryset

    @action(detail=False, methods=["post"])
    def upload(self, request):
        account = MoneyAccount.objects.filter(school=request.user.school_id, pk=_int(request, "account")).exclude(kind="cash").first()
        if account is None or "file" not in request.FILES:
            fail("Choose an account and a file.", "ငွေစာရင်းနှင့် ဖိုင်ကို ရွေးပါ။")
        return Response(operations.import_statement(account, request.user, request.FILES["file"]))

    @action(detail=True)
    def candidates(self, request, pk=None):
        return Response([
            {"id": c.pk, "number": c.entry.number, "date": c.entry.date, "memo": c.entry.memo}
            for c in operations.candidates(self.get_object())[:20]
        ])

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def match(self, request, pk=None):
        line = ledger.lock(self.get_object())
        return self.reply(operations.match_line(line, _int(request, "journal_line")))


class AccountView(CreateView):
    queryset = Account.objects.all()
    serializer_class = s.AccountSerializer
    write_roles = {"create": OFFICE}
    pagination_class = None


class JournalView(CreateView):
    queryset = JournalEntry.objects.select_related("created_by", "decided_by", "reversed_by").prefetch_related("lines__account")
    serializer_class = s.JournalSerializer
    write_roles = {"create": OFFICE, "reverse": DECIDERS}
    search = ("number", "memo")
    filters = ("status", "source_type", "lines__account", "date__gte", "date__lte")

    def get_queryset(self):
        return super().get_queryset().distinct()

    def perform_save(self, serializer):
        d = serializer.validated_data
        lines = [(l["account"], l.get("debit", ZERO), l.get("credit", ZERO)) for l in d["lines"]]
        return ledger.draft_manual(self.request.user.school, self.request.user, d["date"], d["memo"], lines)

    @action(detail=True, methods=["post"])
    def reverse(self, request, pk=None):
        return self.reply(ledger.reverse_manual(self.get_object(), request.user, timezone.localdate()), 201)


class PeriodView(BaseView):
    queryset = FiscalPeriod.objects.select_related("closed_by")
    serializer_class = s.PeriodSerializer
    write_roles = {"create": DECIDERS, "close": DECIDERS}
    pagination_class = None

    @transaction.atomic
    def create(self, request):
        operations.add_fiscal_year(request.user.school, request.user, drf.DateField().run_validation(request.data.get("start")))
        return Response(self.get_serializer(self.get_queryset(), many=True).data, status=201)

    @action(detail=True)
    def check(self, request, pk=None):
        return Response({"blocks": operations.closing_blocks(self.get_object())})

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        return self.reply(operations.close_period(self.get_object(), request.user))


# ---------- Settings ----------


class SettingsView(CreateView):
    queryset = FinanceSettings.objects.select_related("created_by", "decided_by")
    serializer_class = s.SettingsSerializer
    write_roles = {"create": OFFICE}

    @action(detail=False)
    def current(self, request):
        return Response(self.get_serializer(ledger.settings_for(request.user.school)).data)


class MoneyAccountView(CreateView):
    queryset = MoneyAccount.objects.select_related("ledger")
    serializer_class = s.MoneyAccountSerializer
    write_roles = {"create": DECIDERS, "edit": DECIDERS, "toggle": DECIDERS}
    pagination_class = None

    def perform_save(self, serializer):
        item = ledger.add_money_account(self.request.user.school, self.request.user, **serializer.validated_data)
        audit(self.request.user, "create", item)
        return item

    @action(detail=True, methods=["patch"])
    @transaction.atomic
    def edit(self, request, pk=None):
        """Change the names, number or QR picture. The kind stays, because the books depend on it."""
        item = ledger.lock(self.get_object())
        serializer = self.get_serializer(item, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        new = {k: v for k, v in serializer.validated_data.items() if k in ("name_en", "name_my", "number", "qr")}
        if "qr" not in new and str(request.data.get("remove_qr", "")).lower() == "true":
            new["qr"] = ""
        # The old picture stays in storage, so a wrong change can still be looked into.
        detail = {"number": f"{item.number} → {new['number']}"} if new.get("number", item.number) != item.number else {}
        if "qr" in new:
            detail["qr"] = "changed" if new["qr"] else "removed"
        for field, value in new.items():
            setattr(item, field, value)
        item.save(update_fields=list(new))
        item.ledger.name_en, item.ledger.name_my = item.name_en, item.name_my
        item.ledger.save(update_fields=["name_en", "name_my"])
        audit(request.user, "edit", item, **detail)
        return self.reply(item)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def toggle(self, request, pk=None):
        item = ledger.lock(self.get_object())
        item.is_active = not item.is_active
        item.save(update_fields=["is_active"])
        audit(request.user, "switch_on" if item.is_active else "switch_off", item)
        return self.reply(item)


class AuditSerializer(s.SchoolSerializer):
    at = drf.DateTimeField(source="created_at")
    user = s.SchoolRef(source="actor", read_only=True)
    action = drf.SerializerMethodField()
    label = drf.SerializerMethodField()
    detail = drf.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = ("id", "at", "user", "action", "target_type", "label", "detail")

    def get_action(self, item) -> str:
        return item.action.removeprefix(PREFIX)

    def get_label(self, item) -> str:
        return item.changes.get("label", "")

    def get_detail(self, item) -> dict:
        return {k: v for k, v in item.changes.items() if k != "label"}


class AuditView(BaseView):
    """The finance part of the shared audit log."""

    queryset = AuditLog.objects.filter(action__startswith=PREFIX).select_related("actor")
    serializer_class = AuditSerializer
    read_roles = DECIDERS
    search = ("changes__label", "actor__full_name")
    filters = ("action", "target_type")


# ---------- Function views ----------


def own_errors(view):
    """Finance answers errors in both languages; the shared settings keep DRF's own format for the other modules."""
    view.cls.get_exception_handler = lambda self: handler
    # These answers are built by hand, so the API docs show them as plain objects.
    return extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)(view)


def _int(request, name):
    value = request.data.get(name) if request.method == "POST" else request.query_params.get(name)
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        raise drf.ValidationError({name: "Invalid number."})


def _date(request, name, default):
    value = request.query_params.get(name)
    if not value:
        return default
    try:
        return datetime.date.fromisoformat(value)
    except ValueError:
        raise drf.ValidationError({name: "Invalid date."})


@own_errors
@api_view(["GET"])
@permission_classes([FinanceUser])
def me(request):
    """What the shared /api/auth/me/ does not know: the person's position in Finance and the school's letterhead."""
    return Response({"position": position(request.user), "school": letterhead(request.user.school)})


WEAK = {
    "password_too_short": ("The new password needs at least 8 letters or numbers.", "စကားဝှက်အသစ်မှာ အနည်းဆုံး စာလုံး ၈ လုံး ပါရပါမည်။"),
    "password_too_common": ("This password is too easy to guess. Choose another one.", "ဤစကားဝှက်က ခန့်မှန်းရ လွယ်လွန်းပါသည်။ အခြားတစ်ခု ရွေးပါ။"),
    "password_too_similar": ("The new password is too close to your name.", "စကားဝှက်အသစ်က သင့်အမည်နှင့် ဆင်တူလွန်းပါသည်။"),
    "password_entirely_numeric": ("The new password needs some letters too.", "စကားဝှက်အသစ်မှာ အက္ခရာများလည်း ပါရပါမည်။"),
}


class PasswordRate(UserRateThrottle):
    """Stops guessing on a computer that was left open."""

    scope = "finance-password"
    rate = "10/min"


@own_errors
@api_view(["POST"])
@permission_classes([FinanceUser])
@throttle_classes([PasswordRate])
def password(request):
    """The signed-in person changes their own password. This computer stays signed in; every other one is signed out."""
    user, new = request.user, str(request.data.get("new", ""))
    if not user.check_password(str(request.data.get("current", ""))):
        fail("The present password is not correct.", "လက်ရှိ စကားဝှက် မမှန်ပါ။")
    if user.check_password(new):
        fail("The new password is the same as the present one.", "စကားဝှက်အသစ်က လက်ရှိစကားဝှက်နှင့် တူနေပါသည်။")
    try:
        validate_password(new, user)
    except ValidationError as error:
        fail(*WEAK[error.error_list[0].code])
    with transaction.atomic():
        user.set_password(new)
        user.save(update_fields=["password"])
        audit(user, "password", user, label=user.full_name)
    update_session_auth_hash(request, user)
    return Response({"changed": True})


@own_errors
@api_view(["GET"])
@permission_classes([FinanceUser])
def lookups(request):
    return Response(s.lookups(request.user))


@own_errors
@api_view(["GET"])
@permission_classes([FinanceUser])
def dashboard(request):
    data = reports.dashboard(request.user.school)
    if position(request.user) == "cashier":
        # Costs include salaries, so a cashier only sees collections.
        for month in data["trend"]:
            month["spent"] = None
        data.update(spent=None, over_budget=[], budget=None)
    return Response(data)


@own_errors
@api_view(["GET"])
@permission_classes([FinanceUser])
def calendar(request):
    return Response(reports.calendar(request.user.school, _date(request, "month", timezone.localdate())))


@own_errors
@api_view(["GET"])
@permission_classes([OfficeUser])
def approval_list(request):
    return Response(approvals.waiting(request.user))


@own_errors
@api_view(["POST"])
@permission_classes([OfficeUser])
def approval_decide(request, kind, pk, decision):
    if kind not in approvals.KINDS or decision not in ("approve", "reject"):
        raise Http404
    note = s.NoteInput(data=request.data)
    note.is_valid(raise_exception=True)
    item = approvals.decide(request.user, kind, pk, decision == "approve", note.validated_data["note"])
    return Response({"id": item.pk, "status": item.status})


@own_errors
@api_view(["GET"])
@permission_classes([FinanceUser])
def report(request, name):
    allowed = ("collections", "outstanding") if position(request.user) == "cashier" else reports.REPORTS
    if name not in reports.REPORTS or name not in allowed:
        raise Http404
    today = timezone.localdate()
    filters = {
        "start": _date(request, "start", today.replace(day=1)), "end": _date(request, "end", today),
        "grade": _int(request, "grade"), "branch": _int(request, "branch"),
    }
    if filters["start"] > filters["end"]:
        fail("The end date is before the start date.", "ကုန်ဆုံးရက်က စတင်ရက်ထက် စောနေပါသည်။")
    data = reports.REPORTS[name](request.user.school, filters)
    if request.query_params.get("file") != "xlsx":
        return Response(data)
    lang = "en" if request.query_params.get("lang") == "en" else "my"
    if name == "outstanding":
        period = str(today)
    else:
        period = f"{filters['start']} – {filters['end']}"
    response = HttpResponse(
        reports.to_excel(data, request.user.school, lang, period),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response["Content-Disposition"] = f'attachment; filename="{name}-{filters["end"]}.xlsx"'
    return response


def _lang(request):
    return "en" if request.query_params.get("lang") == "en" else "my"


def _download(content, name):
    response = HttpResponse(content, content_type=sheets.XLSX)
    response["Content-Disposition"] = f'attachment; filename="{name}.xlsx"'
    response["Cache-Control"] = "private, no-store"
    return response


def _excel(request, parts, name, period=""):
    content = sheets.export(parts, request.user.school, _lang(request), period)
    sheets.log(request.user, "export", f"Excel: {name}", dates=period or "all")
    return _download(content, f"zeeqwat-{name}-{timezone.localdate()}")


EXPORT_VIEWS = {
    "students": StudentView, "invoices": InvoiceView, "payments": PaymentView, "concessions": ConcessionView, "corrections": CorrectionView,
    "expenses": ExpenseView, "suppliers": SupplierView, "salaries": SalaryProfileView, "payroll": PayrollView, "budgets": BudgetView, "journals": JournalView,
}


@extend_schema(responses=OpenApiTypes.BINARY)
@own_errors
@api_view(["GET"])
@permission_classes([FinanceUser])
def export(request):
    """Several lists in one Excel file. Each user gets only the lists they may open on screen."""
    allowed = [n for n, view in EXPORT_VIEWS.items() if position(request.user) in view.read_roles]
    only = request.query_params.get("only")
    if only and only not in allowed:
        raise Http404
    today = timezone.localdate()
    start, end = _date(request, "start", today.replace(month=1, day=1)), _date(request, "end", today)
    if start > end:
        fail("The end date is before the start date.", "ကုန်ဆုံးရက်က စတင်ရက်ထက် စောနေပါသည်။")
    parts = [
        (n, sheets.between(n, EXPORT_VIEWS[n].queryset.filter(school=request.user.school_id), start, end)) for n in ([only] if only else allowed)
    ]
    return _excel(request, parts, only or "all", f"{start} – {end}")


@own_errors
@api_view(["GET", "POST"])
@permission_classes([OfficeUser])
def excel_import(request, kind):
    """GET: the template. POST: check the file (preview) or save it."""
    if kind not in sheets.IMPORTS:
        raise Http404
    if request.method == "GET":
        return _download(sheets.template(kind, request.user.school, _lang(request)), f"zeeqwat-{kind}-template")
    if "file" not in request.FILES:
        fail("Choose a file.", "ဖိုင်ကို ရွေးပါ။")
    return Response(sheets.run_import(request.user, kind, request.FILES["file"], str(request.data.get("preview")).lower() != "false"))


FILES = {
    "payment": (Payment, EVERYONE), "expense": (Expense, EVERYONE), "correction": (Correction, EVERYONE), "concession": (Concession, OFFICE),
    "qr": (MoneyAccount, EVERYONE),
}


@extend_schema(responses=OpenApiTypes.BINARY)
@own_errors
@api_view(["GET"])
@permission_classes([FinanceUser])
def evidence(request, kind, pk):
    model, roles = FILES.get(kind, (None, ()))
    if position(request.user) not in roles:
        raise Http404
    item = model._base_manager.filter(school=request.user.school_id, pk=pk).first()
    file = item and (item.qr if kind == "qr" else item.evidence)
    if not file:
        raise Http404
    response = FileResponse(file.open("rb"))
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@own_errors
@api_view(["GET"])
@permission_classes([IsParent])
def my_children(request):
    """For the Parents module: balances and messages of the signed-in guardian's own children only."""
    guardian = getattr(request.user, "guardian", None)
    if guardian is None or guardian.school_id != request.user.school_id:
        raise Http404
    children = []
    for student in guardian.students.filter(is_active=True):
        account = s.student_account(student)
        children.append({
            "id": student.pk, "code": student.code, "name": {"en": student.name_en, "my": student.name_my},
            "owed": account["owed"], "credit": account["credit"],
            "invoices": list(student.invoices.values("number", "issue_date", "due_date", "total", "credited", "paid", "balance")),
            "receipts": list(student.payments.filter(status="posted").values("number", "date", "amount")),
        })
    messages = Notification.objects.filter(guardian=guardian)[:50]
    return Response({"children": children, "messages": list(messages.values("id", "created_at", "text_en", "text_my"))})
