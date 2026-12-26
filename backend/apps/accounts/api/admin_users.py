from django.contrib.auth.hashers import UNUSABLE_PASSWORD_PREFIX
from django.db.models import Q
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.audit.request import get_client_ip
from apps.schools.tenancy import SchoolScopedMixin

from ..models import User
from ..permissions import IsSchoolAdmin
from ..serializers import (
    USER_STATUSES,
    ActivationLinkSerializer,
    LoginEventSerializer,
    PasswordResetSerializer,
    SchoolUserCreatedSerializer,
    SchoolUserSerializer,
    SchoolUserWriteSerializer,
    UserActivatedSerializer,
)
from ..services import (
    SCHOOL_ROLES,
    AccountRuleError,
    create_school_user,
    deactivate_user,
    reactivate_user,
    reset_password,
    update_school_user,
)

RULE_ERROR = OpenApiResponse(description='Business rule refused the change: {"detail": "<message>"}.')
NOT_FOUND = OpenApiResponse(description="No such user in your school.")


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter("search", str, description="Matches name, email or phone (case-insensitive)."),
            OpenApiParameter("role", str, enum=[role.value for role in SCHOOL_ROLES]),
            OpenApiParameter(
                "status",
                str,
                enum=USER_STATUSES,
                description="active: can sign in; pending: waiting to set a password; inactive: deactivated.",
            ),
        ]
    ),
    retrieve=extend_schema(responses={200: SchoolUserSerializer, 404: NOT_FOUND}),
)
class SchoolUserViewSet(
    SchoolScopedMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """School admins manage the users of their own school. Another school's user is a 404."""

    # Reads are scoped by SchoolScopedMixin: another school's user is a 404 on
    # every detail route. Writes go ONLY through apps.accounts.services, which
    # check the business rules and write the audit log; that is why this viewset
    # does not use CreateModelMixin/UpdateModelMixin and disables the mixin's
    # generic perform_create/perform_update below.

    queryset = User.objects.order_by("full_name", "id")  # stable pagination
    serializer_class = SchoolUserSerializer
    permission_classes = [IsSchoolAdmin]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        if self.action == "list":
            queryset = self._filter_list(queryset)
        return queryset

    def _filter_list(self, queryset):
        params = self.request.query_params
        search = params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(full_name__icontains=search) | Q(email__icontains=search) | Q(phone__icontains=search)
            )
        role = params.get("role")
        if role:
            if role not in SCHOOL_ROLES:
                raise ValidationError({"role": [f"Choose one of: {', '.join(SCHOOL_ROLES)}."]})
            queryset = queryset.filter(role=role)
        status_ = params.get("status")
        if status_:
            unusable = Q(password__startswith=UNUSABLE_PASSWORD_PREFIX)
            if status_ == "active":
                queryset = queryset.filter(is_active=True).exclude(unusable)
            elif status_ == "pending":
                queryset = queryset.filter(unusable, is_active=True)
            elif status_ == "inactive":
                queryset = queryset.filter(is_active=False)
            else:
                raise ValidationError({"status": [f"Choose one of: {', '.join(USER_STATUSES)}."]})
        return queryset

    def handle_exception(self, exc):
        if isinstance(exc, AccountRuleError):
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)

    # Never save through a serializer: SchoolScopedMixin's generic writes would
    # skip the services (no rule checks, no audit row).
    def perform_create(self, serializer):
        raise NotImplementedError("Create users through apps.accounts.services.create_school_user.")

    def perform_update(self, serializer):
        raise NotImplementedError("Update users through apps.accounts.services.update_school_user.")

    @extend_schema(request=SchoolUserWriteSerializer, responses={201: SchoolUserCreatedSerializer, 400: RULE_ERROR})
    def create(self, request):
        serializer = SchoolUserWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, link = create_school_user(actor=request.user, ip=get_client_ip(request), **serializer.validated_data)
        data = {**SchoolUserSerializer(user).data, "activation_link": ActivationLinkSerializer(link).data}
        return Response(data, status=status.HTTP_201_CREATED)

    @extend_schema(
        request=SchoolUserWriteSerializer(partial=True),
        responses={200: SchoolUserSerializer, 400: RULE_ERROR, 404: NOT_FOUND},
    )
    def partial_update(self, request, pk=None):
        user = self.get_object()
        serializer = SchoolUserWriteSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = update_school_user(
            actor=request.user, user=user, changes=serializer.validated_data, ip=get_client_ip(request)
        )
        return Response(SchoolUserSerializer(user).data)

    @extend_schema(request=None, responses={200: UserActivatedSerializer, 400: RULE_ERROR, 404: NOT_FOUND})
    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        user, link = reactivate_user(actor=request.user, user=self.get_object(), ip=get_client_ip(request))
        return Response(
            {
                "user": SchoolUserSerializer(user).data,
                "activation_link": ActivationLinkSerializer(link).data if link else None,
            }
        )

    @extend_schema(request=None, responses={200: SchoolUserSerializer, 400: RULE_ERROR, 404: NOT_FOUND})
    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        user = deactivate_user(actor=request.user, user=self.get_object(), ip=get_client_ip(request))
        return Response(SchoolUserSerializer(user).data)

    @extend_schema(request=None, responses={200: PasswordResetSerializer, 400: RULE_ERROR, 404: NOT_FOUND})
    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        link = reset_password(actor=request.user, user=self.get_object(), ip=get_client_ip(request))
        return Response({"activation_link": ActivationLinkSerializer(link).data})

    @extend_schema(responses={200: LoginEventSerializer(many=True), 404: NOT_FOUND})
    @action(detail=True, methods=["get"], url_path="login-history")
    def login_history(self, request, pk=None):
        user = self.get_object()
        events = user.login_events.order_by("-created_at", "-id")
        page = self.paginate_queryset(events)
        return self.get_paginated_response(LoginEventSerializer(page, many=True).data)
