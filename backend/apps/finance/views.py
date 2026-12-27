import datetime

from django.db import transaction
from django.http import FileResponse, Http404, HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers as drf
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response

from apps.audit.models import AuditLog
from apps.finance.api_base import SchoolViewSet
from apps.finance.errors import fail, handler

from . import approvals, ledger, operations, reports
from . import serializers as s
from .access import DECIDERS, EVERYONE, OFFICE, FinanceAction, FinanceUser, OfficeUser, position
from .history import PREFIX, audit
from .models import (
    ZERO, Account, Budget, Expense, ExpenseCategory, FinanceSettings, FiscalPeriod, JournalEntry, JournalLine, MoneyAccount,
    Reconciliation, StatementLine, Supplier, letterhead,
)


class BaseView(SchoolViewSet):
    permission_classes = [FinanceAction]
    read_roles = OFFICE
    write_roles = {}

    def valid(self, serializer_class, data=None):
        serializer = serializer_class(data=self.request.data if data is None else data, context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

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


# ---------- Expenses and budgets ----------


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
        detail = {"number": (item.number, new["number"])} if new.get("number", item.number) != item.number else {}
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
        return item.changes.get("label", [None, ""])[1]

    def get_detail(self, item) -> dict:
        pairs = {k: v for k, v in item.changes.items() if k != "label"}
        return {k: after if before is None else f"{before or '—'} → {after or '—'}" for k, (before, after) in pairs.items()}


class AuditView(BaseView):
    """The finance part of the shared audit log."""

    queryset = AuditLog.objects.filter(action__startswith=PREFIX).select_related("actor")
    serializer_class = AuditSerializer
    read_roles = DECIDERS
    search = ("changes__label__1", "actor__full_name")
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
        # The totals of the whole school are for the office.
        data.update(spent=None, trend=[], over_budget=[], budget=None)
    return Response(data)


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
@permission_classes([OfficeUser])
def report(request, name):
    if name not in reports.REPORTS:
        raise Http404
    today = timezone.localdate()
    filters = {"start": _date(request, "start", today.replace(day=1)), "end": _date(request, "end", today)}
    if filters["start"] > filters["end"]:
        fail("The end date is before the start date.", "ကုန်ဆုံးရက်က စတင်ရက်ထက် စောနေပါသည်။")
    data = reports.REPORTS[name](request.user.school, filters)
    if request.query_params.get("file") != "xlsx":
        return Response(data)
    lang = "en" if request.query_params.get("lang") == "en" else "my"
    period = f"{filters['start']} – {filters['end']}"
    response = HttpResponse(
        reports.to_excel(data, request.user.school, lang, period),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response["Content-Disposition"] = f'attachment; filename="{name}-{filters["end"]}.xlsx"'
    return response


FILES = {"expense": (Expense, EVERYONE), "qr": (MoneyAccount, EVERYONE)}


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
