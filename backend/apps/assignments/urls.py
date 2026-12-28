from django.urls import path

from . import views

urlpatterns = [
    path("assignments/", views.AssignmentsView.as_view()),
    path("assignments/<int:pk>/", views.AssignmentView.as_view()),
    path("assignments/<int:pk>/publish/", views.PublishView.as_view()),
    path("submissions/<int:pk>/grade/", views.GradeView.as_view()),
    path("resources/", views.ResourcesView.as_view()),
    path("resources/<int:pk>/", views.ResourceView.as_view()),
]
