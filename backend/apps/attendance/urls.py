from django.urls import path

from . import views

urlpatterns = [
    path("options/", views.OptionsView.as_view()),
    path("register/", views.RegisterView.as_view()),
    path("summary/", views.SummaryView.as_view()),
    path("registers/<uuid:pk>/corrections/", views.CorrectionView.as_view()),
]
