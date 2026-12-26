from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import SimpleRouter

from apps.accounts.api.admin_users import SchoolUserViewSet
from apps.accounts.urls import auth_urls

admin_router = SimpleRouter()
admin_router.register("users", SchoolUserViewSet, basename="admin-users")

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/", include(auth_urls)),
    path("api/admin/", include(admin_router.urls)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
