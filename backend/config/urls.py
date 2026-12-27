from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import SimpleRouter

from apps.accounts.api.admin_users import SchoolUserViewSet
from apps.accounts.api.dashboard import DashboardSummaryView
from apps.accounts.urls import auth_urls
from apps.audit.api import AuditLogViewSet

admin_router = SimpleRouter()
admin_router.register("users", SchoolUserViewSet, basename="admin-users")
admin_router.register("audit-logs", AuditLogViewSet, basename="admin-audit-logs")

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/", include(auth_urls)),
    path("api/admin/dashboard/summary/", DashboardSummaryView.as_view(), name="admin-dashboard-summary"),
    path("api/admin/", include(admin_router.urls)),
    path("api/finance/", include("apps.finance.urls")),
    path("api/student/", include("apps.student_portal.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
