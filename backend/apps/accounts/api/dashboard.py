from django.db.models import Count, Q
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Role, User
from ..permissions import IsSchoolAdmin

# Which roles each dashboard count covers.
SUMMARY_ROLES = {
    "students": (Role.STUDENT,),
    "teachers": (Role.FACULTY,),
    "staff": (Role.SCHOOL_ADMIN, Role.FINANCE),
}


class DashboardSummaryView(APIView):
    """Counts of active users in the admin's own school."""

    permission_classes = [IsSchoolAdmin]

    @extend_schema(
        responses=inline_serializer(
            "DashboardSummary",
            {name: serializers.IntegerField() for name in SUMMARY_ROLES},
        )
    )
    def get(self, request):
        users = User.objects.filter(school_id=request.user.school_id, is_active=True)
        counts = users.aggregate(
            **{name: Count("id", filter=Q(role__in=roles)) for name, roles in SUMMARY_ROLES.items()}
        )
        return Response(counts)
