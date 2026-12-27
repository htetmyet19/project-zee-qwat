from django.core.exceptions import FieldDoesNotExist, ValidationError
from rest_framework import mixins, pagination, serializers, viewsets

from apps.schools.tenancy import SchoolScopedMixin

from .errors import handler


class Pages(pagination.PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 500


class SchoolRef(serializers.PrimaryKeyRelatedField):
    """Reads as {id, en, my, code}; writes as an id that must belong to the user's own school."""

    def use_pk_only_optimization(self):
        return False

    def get_queryset(self):
        queryset = super().get_queryset()
        if queryset is None:
            return None
        try:
            queryset.model._meta.get_field("school")
        except FieldDoesNotExist:
            return queryset
        return queryset.filter(school_id=self.context["request"].user.school_id)

    def to_representation(self, value):
        text = str(value)
        out = {"id": value.pk, "en": getattr(value, "name_en", None) or getattr(value, "full_name", None) or text, "my": getattr(value, "name_my", None) or getattr(value, "full_name", None) or text}
        if getattr(value, "code", None):
            out["code"] = value.code
        return out


class SchoolSerializer(serializers.ModelSerializer):
    serializer_related_field = SchoolRef


class SchoolViewSet(SchoolScopedMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    pagination_class = Pages
    search = ()
    filters = ()

    def get_exception_handler(self):
        return handler

    def get_queryset(self):
        from django.db.models import Q

        queryset = super().get_queryset()
        if self.action != "list":
            return queryset
        params = self.request.query_params
        for name in self.filters:
            value = params.get(name)
            if value:
                try:
                    queryset = queryset.filter(**{name: value})
                except (ValueError, TypeError, ValidationError):
                    queryset = queryset.none()
        text = params.get("q", "").strip()
        if text and self.search:
            match = Q()
            for name in self.search:
                match |= Q(**{name + "__icontains": text})
            queryset = queryset.filter(match)
        return queryset
