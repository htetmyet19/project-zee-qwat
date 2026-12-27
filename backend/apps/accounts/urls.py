from django.urls import path

from .api.auth import ActivateView, CsrfView, LoginView, LogoutView, MeView

auth_urls = [
    path("csrf/", CsrfView.as_view(), name="auth-csrf"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("activate/", ActivateView.as_view(), name="auth-activate"),
]
