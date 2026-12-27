from django.urls import path

from .views import StudentRequestCancelView, StudentRequestDetailView, StudentRequestListView

urlpatterns = [
    path("requests/", StudentRequestListView.as_view(), name="student-requests"),
    path("requests/<int:pk>/", StudentRequestDetailView.as_view(), name="student-request-detail"),
    path(
        "requests/<int:pk>/cancel/",
        StudentRequestCancelView.as_view(),
        name="student-request-cancel",
    ),
]
