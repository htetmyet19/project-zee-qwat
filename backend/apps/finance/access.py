"""Who may do what in Finance.

The shared accounts app has one role, "finance". Finance also needs to know the person's position, because the one who
asks for money may not be the one who approves it.

The school admin has the last word on approvals but does not do the daily work: they may read everything and decide on
requests (approvals.py). Every other write is refused.
"""
from rest_framework.permissions import SAFE_METHODS

from apps.accounts.models import Role
from apps.accounts.permissions import HasRole

ADMIN, MANAGER, CLERK, CASHIER = "admin", "manager", "clerk", "cashier"
DECIDERS = (ADMIN, MANAGER)
OFFICE = DECIDERS + (CLERK,)
EVERYONE = OFFICE + (CASHIER,)


def position(user):
    """The person's place in Finance, or "" for everyone else. Without a saved position a finance user is a clerk, who cannot approve."""
    if user.role == Role.SCHOOL_ADMIN:
        return ADMIN
    if user.role != Role.FINANCE:
        return ""
    if not hasattr(user, "_finance_position"):
        from .models import FinanceMember

        user._finance_position = FinanceMember.objects.filter(user=user.pk).values_list("position", flat=True).first() or CLERK
    return user._finance_position


class FinanceUser(HasRole):
    allowed_roles = (Role.SCHOOL_ADMIN, Role.FINANCE)


class OfficeUser(FinanceUser):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and position(request.user) in OFFICE


class FinanceAction(FinanceUser):
    """Each view declares which positions may read and which may run each action."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if request.method not in SAFE_METHODS and position(request.user) == ADMIN:
            return False
        allowed = view.write_roles.get(view.action)
        if allowed is None:
            # An undeclared write is refused, so a new action is closed until someone opens it.
            allowed = view.read_roles if request.method in SAFE_METHODS else ()
        return position(request.user) in allowed
