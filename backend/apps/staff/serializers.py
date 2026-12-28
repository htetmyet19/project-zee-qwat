import re

from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.models import User
from apps.schools.api_base import SchoolScopedFieldsMixin, SchoolScopedSerializer

from .models import StaffMember
from .services import ACCOUNT_TAKEN, LEFT_BEFORE_JOINED, PHONE_INVALID, STAFF_CODE_TAKEN, STAFF_LOGIN_ROLES

# Digits are [0-9], never \d: Python's \d also matches Burmese digits.
PHONE_RE = re.compile(r"(?=.*[0-9])[0-9+\- ]+")


def staff_login_users(school):
    """The logins a staff record may link to: active faculty, finance and school_admin users of ``school``."""
    return User.objects.filter(school=school, role__in=STAFF_LOGIN_ROLES, is_active=True)


def _value(attrs, instance, name):
    """The value being saved: the sent one, else the stored one (PATCH), else None."""
    if name in attrs:
        return attrs[name]
    return getattr(instance, name) if instance is not None else None


class StaffLoginSerializer(serializers.ModelSerializer):
    """The login linked to a staff record. ``role`` is the login's current role."""

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "role", "is_active"]
        read_only_fields = fields


class StaffAccountOptionSerializer(serializers.ModelSerializer):
    """A login in the "Fill from a login" picker; ``phone`` fills the form's phone."""

    class Meta:
        model = User
        fields = ["id", "full_name", "email", "phone", "role"]
        read_only_fields = fields


class StaffMemberSerializer(SchoolScopedSerializer):
    """A staff record. ``user`` is writable on create only; afterwards use link-account / unlink-account."""

    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), allow_null=True, required=False)
    status = serializers.SerializerMethodField()

    class Meta:
        model = StaffMember
        fields = [
            "id", "staff_code", "full_name", "name_my", "position", "position_my", "staff_type",
            "joined_on", "left_on", "phone", "email", "address", "is_active", "status", "user",
            "created_at",
        ]
        read_only_fields = ["created_at"]
        validators = []

    def get_fields(self):
        fields = super().get_fields()
        if self.instance is not None:  # the login is changed through link / unlink only
            fields["user"] = StaffLoginSerializer(read_only=True)
        return fields

    def school_querysets(self, school):
        return {"user": staff_login_users(school)}

    @extend_schema_field(OpenApiTypes.STR)
    def get_status(self, obj) -> str:
        return obj.status_on(timezone.localdate())

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not isinstance(self.fields["user"], StaffLoginSerializer):  # create: render the login, not its id
            data["user"] = StaffLoginSerializer(instance.user).data if instance.user_id else None
        return data

    def validate(self, attrs):
        instance = self.instance
        errors = {}
        if "staff_code" in attrs:
            code = attrs["staff_code"]
            taken = StaffMember.objects.filter(school=self.school, staff_code=code)
            if instance is not None:
                taken = taken.exclude(pk=instance.pk)
            if taken.exists():
                errors["staff_code"] = [STAFF_CODE_TAKEN.format(code=code)]
        if "phone" in attrs and not PHONE_RE.fullmatch(attrs["phone"]):
            errors["phone"] = [PHONE_INVALID]
        joined_on, left_on = _value(attrs, instance, "joined_on"), _value(attrs, instance, "left_on")
        if left_on is not None and joined_on is not None and left_on < joined_on:
            errors["left_on"] = [LEFT_BEFORE_JOINED]
        user = attrs.get("user")  # create only: read-only on update
        if user is not None and StaffMember.objects.filter(user=user).exists():
            errors["user"] = [ACCOUNT_TAKEN]
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class StaffLinkSerializer(SchoolScopedFieldsMixin, serializers.Serializer):
    """The link-account body. Whether the record or the login is already linked is checked by the service."""

    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())

    def school_querysets(self, school):
        return {"user": staff_login_users(school)}
