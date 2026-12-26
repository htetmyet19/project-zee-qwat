from rest_framework import serializers

from apps.schools.models import School

from .models import User


class LoginSerializer(serializers.Serializer):
    email = serializers.CharField(max_length=254)  # matches LoginEvent.email; not EmailField, so bad input gets the generic message
    password = serializers.CharField(trim_whitespace=False)


class ActivateSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    password = serializers.CharField(trim_whitespace=False, max_length=128)


class SchoolSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = School
        fields = ["id", "name"]


class MeSerializer(serializers.ModelSerializer):
    school = SchoolSummarySerializer(read_only=True)

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "role", "preferred_language", "school"]
        read_only_fields = fields
