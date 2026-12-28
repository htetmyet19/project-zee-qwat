from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.audit.request import get_client_ip
from apps.schools.api_base import AuditedSchoolViewSet, RuleError

from . import services
from .models import StaffMember, StaffType
from .serializers import (
    StaffAccountOptionSerializer,
    StaffLinkSerializer,
    StaffMemberSerializer,
    staff_login_users,
)

STATUS_VALUES = ("active", "left", "inactive")
LOGIN_VALUES = ("linked", "none")


def _choice_error(values) -> str:
    return f"Choose one of: {', '.join(values)}."


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter("search", str),
            OpenApiParameter("staff_type", str, enum=list(StaffType.values)),
            OpenApiParameter("status", str, enum=list(STATUS_VALUES)),
            OpenApiParameter("login", str, enum=list(LOGIN_VALUES)),
        ]
    )
)
class StaffMemberViewSet(AuditedSchoolViewSet):
    """Staff records by name, with an optional linked login.

    Date edits are checked against the person's marks and the closed months
    under the school lock, so a concurrent day save or close can't slip in.
    """

    queryset = StaffMember.objects.select_related("user")
    serializer_class = StaffMemberSerializer
    audit_name = "staff"
    audit_fields = (
        "staff_code", "full_name", "name_my", "position", "position_my", "staff_type",
        "joined_on", "left_on", "phone", "email", "address", "is_active",
    )
    integrity_messages = {"staff_left_not_before_joined": services.LEFT_BEFORE_JOINED}

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        if self.action == "list":
            queryset = self._filter_list(queryset)
        return queryset.order_by("full_name", "staff_code", "id")

    def _filter_list(self, queryset):
        params = self.request.query_params
        staff_type = params.get("staff_type")
        if staff_type:
            if staff_type not in StaffType.values:
                raise ValidationError({"staff_type": [_choice_error(StaffType.values)]})
            queryset = queryset.filter(staff_type=staff_type)
        status_value = params.get("status")
        if status_value:
            if status_value not in STATUS_VALUES:
                raise ValidationError({"status": [_choice_error(STATUS_VALUES)]})
            # The rule of StaffMember.status_on: on the last working day itself the person is active.
            today = timezone.localdate()
            if status_value == "inactive":
                queryset = queryset.filter(is_active=False)
            elif status_value == "left":
                queryset = queryset.filter(is_active=True, left_on__lt=today)
            else:
                queryset = queryset.filter(Q(left_on__isnull=True) | Q(left_on__gte=today), is_active=True)
        login = params.get("login")
        if login:
            if login not in LOGIN_VALUES:
                raise ValidationError({"login": [_choice_error(LOGIN_VALUES)]})
            queryset = queryset.filter(user__isnull=login == "none")
        search = params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(full_name__icontains=search)
                | Q(name_my__icontains=search)
                | Q(staff_code__icontains=search)
                | Q(phone__icontains=search)
                | Q(position__icontains=search)
            )
        return queryset

    def before_save(self, serializer):
        services.lock_school(self.request.user.school_id)
        data, instance = serializer.validated_data, serializer.instance
        # R2: the race message names the code being saved.
        self._saving_code = data.get("staff_code", instance.staff_code if instance is not None else "")
        if instance is None:
            return  # R7: a create isn't checked against closed months
        # Re-read under the lock: the instance loaded before it may carry stale dates.
        fresh = StaffMember.objects.select_for_update().get(pk=instance.pk)
        errors = services.check_staff_dates(
            fresh,
            joined_on=data.get("joined_on", fresh.joined_on),
            left_on=data.get("left_on", fresh.left_on),
        )
        if errors:
            raise serializers.ValidationError(errors)

    def _integrity_rule_error(self, exc):
        if "staff_code_unique_per_school" in str(exc):
            return RuleError(services.STAFF_CODE_TAKEN.format(code=self._saving_code))
        return super()._integrity_rule_error(exc)

    def perform_create(self, serializer):
        """R5: create, then link the sent login, in one transaction; a refused link rolls the create back."""
        user = serializer.validated_data.pop("user", None)
        with transaction.atomic():
            super().perform_create(serializer)
            if user is not None:
                serializer.instance = services.link_account(
                    actor=self.request.user, staff=serializer.instance, user=user,
                    ip=get_client_ip(self.request),
                )

    def perform_destroy(self, instance):
        with transaction.atomic():
            services.lock_school(instance.school_id)
            super().perform_destroy(instance)

    @extend_schema(request=StaffLinkSerializer, responses=StaffMemberSerializer)
    @action(detail=True, methods=["post"], url_path="link-account")
    def link_account(self, request, pk=None):
        staff = self.get_object()  # before the body: another school's id is 404
        body = StaffLinkSerializer(data=request.data, context=self.get_serializer_context())
        body.is_valid(raise_exception=True)
        staff = services.link_account(
            actor=request.user, staff=staff, user=body.validated_data["user"], ip=get_client_ip(request)
        )
        return Response(self.get_serializer(staff).data)

    @extend_schema(request=None, responses=StaffMemberSerializer)
    @action(detail=True, methods=["post"], url_path="unlink-account")
    def unlink_account(self, request, pk=None):
        staff = services.unlink_account(actor=request.user, staff=self.get_object(), ip=get_client_ip(request))
        return Response(self.get_serializer(staff).data)

    @extend_schema(responses=StaffAccountOptionSerializer(many=True))
    @action(detail=False, methods=["get"], url_path="account-options", pagination_class=None)
    def account_options(self, request):
        """Active faculty, finance and school_admin logins of this school that no staff record uses."""
        users = staff_login_users(request.user.school).filter(staff_record__isnull=True).order_by("full_name", "email")
        return Response(StaffAccountOptionSerializer(users, many=True).data)
