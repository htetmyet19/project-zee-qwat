from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views as v

router = SimpleRouter()
for name, view in {
    "students": v.StudentView, "fee-categories": v.FeeCategoryView, "fee-structures": v.FeeStructureView, "invoices": v.InvoiceView,
    "payments": v.PaymentView, "extensions": v.ExtensionView, "concessions": v.ConcessionView, "corrections": v.CorrectionView,
    "suppliers": v.SupplierView, "expense-categories": v.ExpenseCategoryView, "expenses": v.ExpenseView,
    "salaries": v.SalaryProfileView, "advances": v.SalaryAdvanceView, "payroll": v.PayrollView, "budgets": v.BudgetView,
    "reconciliations": v.ReconciliationView, "statement": v.StatementView, "accounts": v.AccountView, "journals": v.JournalView,
    "periods": v.PeriodView, "settings": v.SettingsView, "money-accounts": v.MoneyAccountView, "audit": v.AuditView,
}.items():
    router.register(name, view, basename=name)

urlpatterns = [
    path("me/", v.me),
    path("password/", v.password),
    path("lookups/", v.lookups),
    path("dashboard/", v.dashboard),
    path("calendar/", v.calendar),
    path("approvals/", v.approval_list),
    path("approvals/<slug:kind>/<int:pk>/<slug:decision>/", v.approval_decide),
    path("reports/<slug:name>/", v.report),
    path("files/<slug:kind>/<int:pk>/", v.evidence),
    path("export/", v.export),
    path("import/<slug:kind>/", v.excel_import),
    path("my-children/", v.my_children),
] + router.urls
