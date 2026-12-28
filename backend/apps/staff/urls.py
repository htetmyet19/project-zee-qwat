from rest_framework.routers import SimpleRouter

from .api import StaffMemberViewSet

router = SimpleRouter()
router.register("staff", StaffMemberViewSet, basename="admin-staff")

urlpatterns = [*router.urls]
