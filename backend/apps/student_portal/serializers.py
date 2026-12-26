from rest_framework import serializers

from .models import LeaveReason, RequestType, StudentRequest


class StudentRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentRequest
        fields = [
            "id",
            "type",
            "start_date",
            "end_date",
            "leave_reason",
            "guardian_informed",
            "reason",
            "status",
            "review_note",
            "created_at",
            "closed_at",
        ]
        read_only_fields = fields


class StudentRequestCreateSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=RequestType.choices)
    start_date = serializers.DateField(required=False, allow_null=True, default=None)
    end_date = serializers.DateField(required=False, allow_null=True, default=None)
    leave_reason = serializers.ChoiceField(
        choices=LeaveReason.choices, required=False, allow_blank=True, default=""
    )
    guardian_informed = serializers.BooleanField(required=False, default=False)
    reason = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=1000
    )

    def validate(self, attrs):
        is_leave = attrs["type"] == RequestType.LEAVE
        # Drop answers that don't belong to this type of request.
        if not is_leave:
            attrs.update(end_date=None, leave_reason="", guardian_informed=False)
            if attrs["type"] != RequestType.ATTENDANCE_CORRECTION:
                attrs["start_date"] = None

        start, end = attrs["start_date"], attrs["end_date"]
        errors = {}
        if start is None and (is_leave or attrs["type"] == RequestType.ATTENDANCE_CORRECTION):
            errors["start_date"] = "Choose a date."
        if is_leave:
            if end is None:
                errors["end_date"] = "Choose a date."
            elif start is not None and end < start:
                errors["end_date"] = "The last day can't be before the first day."
            if not attrs["leave_reason"]:
                errors["leave_reason"] = "Choose a reason."
            if not attrs["guardian_informed"]:
                errors["guardian_informed"] = "Tell your parent or guardian first."
        if not attrs["reason"] and (not is_leave or attrs["leave_reason"] == LeaveReason.OTHER):
            errors["reason"] = "Write a few words."
        if errors:
            raise serializers.ValidationError(errors)
        return attrs
