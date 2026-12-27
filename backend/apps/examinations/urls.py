from django.urls import path

from . import views

urlpatterns = [
    path("exams/", views.ExamsView.as_view()),
    path("exams/papers/<int:pk>/question-paper/", views.QuestionPaperView.as_view()),
    path("marks/", views.PapersView.as_view()),
    path("marks/<int:pk>/", views.MarksView.as_view()),
    path("marks/<int:pk>/submit/", views.SubmitMarksView.as_view()),
    path("marks/<int:pk>/corrections/", views.MarksCorrectionView.as_view()),
]
