from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import SimpleRouter

from apps.academics.api import (
    AcademicYearViewSet,
    CurriculumView,
    GradeViewSet,
    SectionViewSet,
    SubjectViewSet,
    TeacherOptionsView,
    TeachingAssignmentViewSet,
    TermViewSet,
)
from apps.accounts.api.admin_users import SchoolUserViewSet
from apps.accounts.api.dashboard import DashboardSummaryView
from apps.accounts.urls import auth_urls
from apps.audit.api import AuditLogViewSet
from apps.schools.api import SchoolSettingsView
from apps.students.api import (
    EnrollmentViewSet,
    GuardianLinkViewSet,
    GuardianViewSet,
    StudentViewSet,
)

admin_router = SimpleRouter()
admin_router.register("users", SchoolUserViewSet, basename="admin-users")
admin_router.register("audit-logs", AuditLogViewSet, basename="admin-audit-logs")
admin_router.register("academic-years", AcademicYearViewSet, basename="admin-academic-years")
admin_router.register("terms", TermViewSet, basename="admin-terms")
admin_router.register("grades", GradeViewSet, basename="admin-grades")
admin_router.register("sections", SectionViewSet, basename="admin-sections")
admin_router.register("subjects", SubjectViewSet, basename="admin-subjects")
admin_router.register(
    "teaching-assignments", TeachingAssignmentViewSet, basename="admin-teaching-assignments"
)
admin_router.register("students", StudentViewSet, basename="admin-students")
admin_router.register("enrollments", EnrollmentViewSet, basename="admin-enrollments")
admin_router.register("guardians", GuardianViewSet, basename="admin-guardians")
admin_router.register("guardian-links", GuardianLinkViewSet, basename="admin-guardian-links")

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/", include(auth_urls)),
    path("api/admin/dashboard/summary/", DashboardSummaryView.as_view(), name="admin-dashboard-summary"),
    path("api/admin/curriculum/", CurriculumView.as_view(), name="admin-curriculum"),
    path("api/admin/teacher-options/", TeacherOptionsView.as_view(), name="admin-teacher-options"),
    path("api/admin/school-settings/", SchoolSettingsView.as_view(), name="admin-school-settings"),
    path("api/admin/", include("apps.staff.urls")),
    path("api/admin/", include(admin_router.urls)),
    path("api/finance/", include("apps.finance.urls")),
    path("api/student/", include("apps.student_portal.urls")),
    path("api/teacher/", include("apps.teacher_portal.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
