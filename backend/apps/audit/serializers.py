from rest_framework import serializers

from .models import AuditLog


class AuditActorSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    full_name = serializers.CharField(read_only=True)


class AuditLogSerializer(serializers.ModelSerializer):
    # null when the actor's account was deleted (AuditLog.actor is SET_NULL).
    actor = AuditActorSerializer(read_only=True, allow_null=True)
    # The target user's full name (annotated by AuditLogViewSet); null when the
    # target is not a user, or the user was deleted or belongs to another school.
    target_name = serializers.CharField(read_only=True, allow_null=True)

    class Meta:
        model = AuditLog
        fields = ["id", "action", "target_type", "target_id", "target_name", "changes", "ip_address", "created_at", "actor"]
        read_only_fields = fields
