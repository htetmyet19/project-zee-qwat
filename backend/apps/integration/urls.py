from django.urls import path

from . import dashboard, settings_views, views

urlpatterns = [
    path("context/", views.ContextView.as_view()),
    path("dashboard/", dashboard.DashboardView.as_view()),
    path("profile/", views.ProfileView.as_view()),
    path("classes/", views.ClassesView.as_view()),
    path("timetable/", views.TimetableView.as_view()),
    path("requests/", views.RequestsView.as_view()),
    path("students/", views.StudentsView.as_view()),
    path("students/<uuid:pk>/", views.StudentView.as_view()),
    path("students/<uuid:pk>/remarks/", views.RemarksView.as_view()),
    path("notices/", views.NoticesView.as_view()),
    path("notices/<uuid:pk>/", views.NoticeView.as_view()),
    path("notices/<uuid:pk>/submit/", views.SubmitNoticeView.as_view()),
    path("events/", views.EventsView.as_view()),
    path("notifications/", views.NotificationsView.as_view()),
    path("leave/", views.LeaveView.as_view()),
    path("messages/", views.MessagesView.as_view()),
    path("messages/recipients/", views.RecipientsView.as_view()),
    path("messages/<uuid:pk>/replies/", views.RepliesView.as_view()),
    path("files/", views.FilesView.as_view()),
    path("files/<uuid:pk>/", views.FileView.as_view()),
    path("settings/", settings_views.SettingsView.as_view()),
    path("settings/password/", settings_views.PasswordView.as_view()),
    path("settings/sessions/", settings_views.SessionsView.as_view()),
]
