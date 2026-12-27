"""One place for every approval rule: who may decide, what they decide on, and what happens next."""
from django.utils import timezone
from rest_framework.exceptions import NotFound

from apps.finance.errors import fail

from . import ledger, operations
from .access import ADMIN, MANAGER, position
from .history import audit
from .ledger import lock, money_transaction, settings_for
from .models import Budget, Expense, FinanceSettings, JournalEntry, Reconciliation


def _none(item, user):
    pass


def _expense_level(item, limits):
    return ADMIN if item.over_budget or item.amount > limits.expense_limit else MANAGER


# kind: (model, page, english, burmese, lowest role that may approve, what approval does)
KINDS = {
    "expense": (Expense, "expenses", "Expense", "စရိတ်", _expense_level, operations.approve_expense),
    "budget": (Budget, "budgets", "Budget", "ဘတ်ဂျက်", lambda i, s: ADMIN, operations.approve_budget),
    "reconciliation": (
        Reconciliation, "reconciliation", "Cash or bank closing", "ငွေစာရင်းပိတ်ခြင်း", lambda i, s: MANAGER,
        operations.approve_reconciliation,
    ),
    "journal": (JournalEntry, "ledger", "Journal entry", "စာရင်းသွင်းချက်", lambda i, s: MANAGER, ledger.approve_manual),
    "settings": (FinanceSettings, "settings", "Finance settings", "ဘဏ္ဍာရေးဆက်တင်", lambda i, s: ADMIN, _none),
}
KIND_OF = {row[0]: kind for kind, row in KINDS.items()}


def needed_role(item, limits=None):
    return KINDS[KIND_OF[type(item)]][4](item, limits or settings_for(item.school))


def is_own(item, user):
    return user.pk == item.created_by_id


def can_decide(item, user, limits=None):
    if item.status != "submitted" or is_own(item, user):
        return False
    return position(user) == ADMIN or (position(user) == MANAGER and needed_role(item, limits) == MANAGER)


@money_transaction
def decide(user, kind, pk, accept, note=""):
    model, _, _, _, _, on_approve = KINDS[kind]
    item = model._base_manager.filter(school_id=user.school_id, pk=pk).first()
    if item is None:
        raise NotFound
    item = lock(item)
    if item.status != "submitted":
        fail("This was already decided.", "ဤအရာကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။")
    if is_own(item, user):
        fail("You cannot approve your own request.", "ကိုယ်တိုင်တင်ထားတာကို ကိုယ်တိုင် ခွင့်မပြုနိုင်ပါ။")
    if kind == "expense":
        # Other expenses may have used the budget since this one was sent.
        item.over_budget = operations.expense_is_over(item)
    if not can_decide(item, user):
        fail("This needs the school admin's approval.", "ဤအရာကို ကျောင်းစီမံခန့်ခွဲသူကသာ ခွင့်ပြုနိုင်ပါသည်။")
    if not accept and not note:
        fail("Write the reason.", "အကြောင်းရင်း ရေးပါ။")
    if accept:
        on_approve(item, user)
        if item.status == "submitted":
            item.status = "approved"
    else:
        item.status = "rejected"
    item.decided_by, item.decided_at, item.decision_note = user, timezone.now(), note
    item.save()
    if accept and kind in ("expense", "budget"):
        operations.recheck_waiting_expenses(item.school)
    audit(user, "approve" if accept else "reject", item, note=note)
    return item


def waiting(user):
    """Everything in the school that waits for a decision, newest first."""
    limits = settings_for(user.school)
    rows = []
    for kind, (model, page, en, my, _, _) in KINDS.items():
        for item in model._base_manager.filter(school=user.school_id, status="submitted").select_related("created_by").order_by("-id")[:50]:
            subject = getattr(item, "account", None) or getattr(item, "category", None)
            named = subject or item
            rows.append({
                "kind": kind, "id": item.pk, "page": page, "title": {"en": en, "my": my},
                "subject": {"en": getattr(named, "name_en", str(named)), "my": getattr(named, "name_my", str(named))},
                "amount": getattr(item, "amount", None), "at": item.created_at, "needs": needed_role(item, limits),
                "by": item.created_by and {"en": item.created_by.full_name, "my": item.created_by.full_name},
                "can_decide": can_decide(item, user, limits),
            })
    return sorted(rows, key=lambda r: r["at"], reverse=True)
