"""Every Faculty endpoint, under /api/teacher/."""

from django.urls import include, path

from . import views

urlpatterns = [
    path("dashboard/", views.DashboardView.as_view()),
    path("profile/", views.ProfileView.as_view()),
    path("classes/", views.ClassesView.as_view()),
    path("requests/", views.RequestsView.as_view()),
    path("students/", views.StudentsView.as_view()),
    path("students/<int:pk>/", views.StudentView.as_view()),
    path("students/<int:pk>/remarks/", views.RemarksView.as_view()),
    path("files/", views.FilesView.as_view()),
    path("files/<int:pk>/", views.FileView.as_view()),
    path("attendance/", include("apps.attendance.urls")),
    path("", include("apps.assignments.urls")),
    path("", include("apps.examinations.urls")),
]
