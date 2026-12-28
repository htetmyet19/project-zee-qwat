from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from . import models
from .models import SchoolSettings

PERIOD_LOCKED = "Per-period attendance needs the timetable, which isn't built yet."


class SchoolSettingsSerializer(serializers.ModelSerializer):
    """Reads a school's settings row (saved or unsaved) and validates a partial update.

    It never saves: the view passes the validated data to ``update_school_settings``.
    """

    code = serializers.CharField(source="school.code", read_only=True)
    name = serializers.CharField(max_length=200, source="school.name")
    period_attendance_ready = serializers.SerializerMethodField()
    updated_at = serializers.DateTimeField(read_only=True, allow_null=True)  # null until the first save

    class Meta:
        model = SchoolSettings
        fields = [
            "code",
            "name",
            "name_my",
            "address_en",
            "address_my",
            "phone",
            "email",
            "attendance_mode",
            "school_week",
            "period_attendance_ready",
            "updated_at",
        ]

    @extend_schema_field(OpenApiTypes.BOOL)
    def get_period_attendance_ready(self, obj) -> bool:
        return models.PERIOD_ATTENDANCE_READY

    def validate_email(self, value: str) -> str:
        return value.lower()

    def validate_attendance_mode(self, value: str) -> str:
        # A stored "period" (set in Django admin) may be sent back unchanged.
        if value == "period" and not models.PERIOD_ATTENDANCE_READY and self.instance.attendance_mode != "period":
            raise serializers.ValidationError(PERIOD_LOCKED)
        return value
