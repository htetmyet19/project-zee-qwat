from django.urls import path

from . import views

urlpatterns = [
    path("exams/", views.ExamsView.as_view()),
    path("exams/papers/<uuid:pk>/question-paper/", views.QuestionPaperView.as_view()),
    path("marks/", views.PapersView.as_view()),
    path("marks/<uuid:pk>/", views.MarksView.as_view()),
    path("marks/<uuid:pk>/submit/", views.SubmitMarksView.as_view()),
    path("marks/<uuid:pk>/corrections/", views.MarksCorrectionView.as_view()),
]
