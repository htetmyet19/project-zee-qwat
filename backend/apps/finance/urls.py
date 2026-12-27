from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views as v

router = SimpleRouter()
for name, view in {
    "suppliers": v.SupplierView, "expense-categories": v.ExpenseCategoryView, "expenses": v.ExpenseView, "budgets": v.BudgetView,
    "reconciliations": v.ReconciliationView, "statement": v.StatementView, "accounts": v.AccountView, "journals": v.JournalView,
    "periods": v.PeriodView, "settings": v.SettingsView, "money-accounts": v.MoneyAccountView, "audit": v.AuditView,
}.items():
    router.register(name, view, basename=name)

urlpatterns = [
    path("me/", v.me),
    path("lookups/", v.lookups),
    path("dashboard/", v.dashboard),
    path("approvals/", v.approval_list),
    path("approvals/<slug:kind>/<int:pk>/<slug:decision>/", v.approval_decide),
    path("reports/<slug:name>/", v.report),
    path("files/<slug:kind>/<int:pk>/", v.evidence),
] + router.urls
