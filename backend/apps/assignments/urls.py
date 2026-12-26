from django.urls import path

from . import views

urlpatterns = [
    path("assignments/", views.AssignmentsView.as_view()),
    path("assignments/<uuid:pk>/", views.AssignmentView.as_view()),
    path("assignments/<uuid:pk>/publish/", views.PublishView.as_view()),
    path("submissions/<uuid:pk>/grade/", views.GradeView.as_view()),
    path("resources/", views.ResourcesView.as_view()),
    path("resources/<uuid:pk>/", views.ResourceView.as_view()),
]
