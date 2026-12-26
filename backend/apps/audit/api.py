from django.db.models import Q
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, viewsets
from rest_framework.exceptions import ValidationError

from apps.accounts.permissions import IsSchoolAdmin
from apps.schools.tenancy import SchoolScopedMixin

from .models import AuditAction, AuditLog
from .serializers import AuditLogSerializer


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter("action", str, enum=AuditAction.values),
            OpenApiParameter("user", int, description="A user's id: rows where that user is the target or the actor."),
        ]
    )
)
class AuditLogViewSet(SchoolScopedMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    """The audit log of the admin's own school, newest first. Read-only."""

    queryset = AuditLog.objects.select_related("actor").order_by("-created_at", "-id")  # stable pagination
    serializer_class = AuditLogSerializer
    permission_classes = [IsSchoolAdmin]

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        if self.action == "list":
            queryset = self._filter_list(queryset)
        return queryset

    def _filter_list(self, queryset):
        params = self.request.query_params
        action = params.get("action")
        if action:
            if action not in AuditAction.values:
                raise ValidationError({"action": [f"Choose one of: {', '.join(AuditAction.values)}."]})
            queryset = queryset.filter(action=action)
        user = params.get("user")
        if user:
            try:
                user_id = int(user)
            except ValueError:
                raise ValidationError({"user": ["Enter a user id (a whole number)."]}) from None
            queryset = queryset.filter(Q(target_type="user", target_id=str(user_id)) | Q(actor_id=user_id))
        return queryset
