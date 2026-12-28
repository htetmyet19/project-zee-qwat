from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.schools.models import School
from apps.schools.selectors import school_settings

from .models import LoginEvent, User
from .services import SCHOOL_ROLES


class LoginSerializer(serializers.Serializer):
    email = serializers.CharField(max_length=254)  # matches LoginEvent.email; not EmailField, so bad input gets the generic message
    password = serializers.CharField(trim_whitespace=False)


class ActivateSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    password = serializers.CharField(trim_whitespace=False, max_length=128)


class SchoolSummarySerializer(serializers.ModelSerializer):
    name_my = serializers.SerializerMethodField()

    class Meta:
        model = School
        fields = ["id", "name", "name_my"]

    @extend_schema_field(OpenApiTypes.STR)
    def get_name_my(self, obj) -> str:
        return school_settings(obj).name_my


class MeSerializer(serializers.ModelSerializer):
    school = SchoolSummarySerializer(read_only=True)

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "role", "preferred_language", "school"]
        read_only_fields = fields


# --- Admin user management ----------------------------------------------------

USER_STATUSES = ["active", "pending", "inactive"]
SCHOOL_ROLE_CHOICES = [(role.value, role.label) for role in SCHOOL_ROLES]  # named in ENUM_NAME_OVERRIDES


class SchoolUserSerializer(serializers.ModelSerializer):
    status = serializers.ChoiceField(choices=USER_STATUSES, read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "phone",
            "role",
            "preferred_language",
            "status",
            "last_login",
            "date_joined",
        ]
        read_only_fields = fields


class SchoolUserWriteSerializer(serializers.Serializer):
    """The EDITABLE_FIELDS of create_school_user / update_school_user.

    A plain Serializer, not a ModelSerializer: there is no automatic unique
    validator, so the service owns the duplicate-email check and its message.
    Anything else in the request body (school, is_active, ...) is ignored.
    """

    email = serializers.EmailField(max_length=254)
    full_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=SCHOOL_ROLE_CHOICES)
    preferred_language = serializers.ChoiceField(choices=User.LANGUAGES, required=False)


class ActivationLinkSerializer(serializers.Serializer):
    url = serializers.CharField(read_only=True)
    expires_at = serializers.DateTimeField(read_only=True)


class LoginEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoginEvent
        fields = ["id", "success", "ip_address", "user_agent", "created_at"]
        read_only_fields = fields


# Response shapes, used for the OpenAPI schema; the views build the dicts.


class SchoolUserCreatedSerializer(SchoolUserSerializer):
    activation_link = ActivationLinkSerializer(read_only=True)

    class Meta(SchoolUserSerializer.Meta):
        fields = [*SchoolUserSerializer.Meta.fields, "activation_link"]
        read_only_fields = fields


class UserActivatedSerializer(serializers.Serializer):
    user = SchoolUserSerializer(read_only=True)
    activation_link = ActivationLinkSerializer(read_only=True, allow_null=True)


class PasswordResetSerializer(serializers.Serializer):
    activation_link = ActivationLinkSerializer(read_only=True)
