from django.contrib import admin
from django.urls import include, path

from apps.accounts import views as auth

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/me", auth.me),
    path("api/auth/login", auth.LoginView.as_view()),
    path("api/auth/logout", auth.logout_view),
    path("api/finance/", include("apps.finance.urls")),
]
