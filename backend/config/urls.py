from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.accounts.urls import auth_urls

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/", include(auth_urls)),
    path("api/teacher/attendance/", include("apps.attendance.urls")),
    path("api/teacher/", include("apps.integration.urls")),
    path("api/teacher/", include("apps.assignments.urls")),
    path("api/teacher/", include("apps.examinations.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
