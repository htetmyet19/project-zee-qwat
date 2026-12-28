from django.urls import path
from rest_framework.routers import SimpleRouter

from .api import StaffDayView, StaffMemberViewSet, StaffMonthCloseView, StaffMonthView

router = SimpleRouter()
router.register("staff", StaffMemberViewSet, basename="admin-staff")

urlpatterns = [
    path("staff-attendance/day/", StaffDayView.as_view(), name="admin-staff-day"),
    path("staff-attendance/month/", StaffMonthView.as_view(), name="admin-staff-month"),
    path("staff-attendance/month/close/", StaffMonthCloseView.as_view(), name="admin-staff-month-close"),
    *router.urls,
]
