from django.db.models import Count, Q
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.students.selectors import enrolled_student_count

from ..models import Role, User
from ..permissions import IsSchoolAdmin

# Which roles each user count covers. Students are counted from student records instead.
STAFF_ROLES = {
    "teachers": (Role.FACULTY,),
    "staff": (Role.SCHOOL_ADMIN, Role.FINANCE),
}


class DashboardSummaryView(APIView):
    """Counts for the admin's own school.

    ``students``: active student records enrolled in the current year who haven't
    left (0 with no current year). ``teachers`` and ``staff``: active users by role.
    """

    permission_classes = [IsSchoolAdmin]

    @extend_schema(
        responses=inline_serializer(
            "DashboardSummary",
            {name: serializers.IntegerField() for name in ("students", *STAFF_ROLES)},
        )
    )
    def get(self, request):
        users = User.objects.filter(school_id=request.user.school_id, is_active=True)
        counts = users.aggregate(
            **{name: Count("id", filter=Q(role__in=roles)) for name, roles in STAFF_ROLES.items()}
        )
        return Response({"students": enrolled_student_count(request.user.school), **counts})
