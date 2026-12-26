from django.core.exceptions import FieldDoesNotExist
from rest_framework import mixins, pagination, permissions, serializers, viewsets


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
        out = {"id": value.pk, "en": getattr(value, "name_en", None) or text, "my": getattr(value, "name_my", None) or text}
        if getattr(value, "code", None):
            out["code"] = value.code
        return out


class SchoolSerializer(serializers.ModelSerializer):
    serializer_related_field = SchoolRef


class RolePermission(permissions.BasePermission):
    """Each view declares which roles may read and which roles may run each action."""

    def has_permission(self, request, view):
        user = request.user
        if not (user.is_authenticated and user.school_id):
            return False
        roles = view.write_roles.get(view.action)
        if roles is None:
            # An undeclared write is refused, so a new action is closed until someone opens it.
            roles = view.read_roles if request.method in permissions.SAFE_METHODS else ()
        return user.role in roles


class SchoolViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    permission_classes = [RolePermission]
    pagination_class = Pages
    read_roles = ()
    write_roles = {}
    search = ()
    filters = ()

    def get_queryset(self):
        from django.db.models import Q

        queryset = super().get_queryset().filter(school_id=self.request.user.school_id)
        if self.action != "list":
            return queryset
        params = self.request.query_params
        for name in self.filters:
            value = params.get(name)
            if value:
                try:
                    queryset = queryset.filter(**{name: value})
                except (ValueError, TypeError):
                    queryset = queryset.none()
        text = params.get("q", "").strip()
        if text and self.search:
            match = Q()
            for name in self.search:
                match |= Q(**{name + "__icontains": text})
            queryset = queryset.filter(match)
        return queryset
