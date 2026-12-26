"""Base class for every Faculty endpoint: role check, school scope, teacher identity."""

from drf_spectacular.openapi import AutoSchema
from drf_spectacular.types import OpenApiTypes
from rest_framework.generics import GenericAPIView

from apps.accounts.models import Role
from apps.accounts.permissions import HasRole
from apps.schools.tenancy import SchoolScopedMixin

from .directory import current_teacher
from .errors import ApiError


class IsFaculty(HasRole):
    allowed_roles = (Role.FACULTY,)


class PlainJsonSchema(AutoSchema):
    """These endpoints build JSON by hand; docs/faculty/phase-1.md describes the shapes."""

    def get_request_serializer(self):
        return OpenApiTypes.OBJECT if self.method in ("POST", "PUT", "PATCH") else None

    def get_response_serializers(self):
        return OpenApiTypes.OBJECT

    def get_filter_backends(self):
        return []


class FacultyView(SchoolScopedMixin, GenericAPIView):
    """Set `queryset` on views with a `pk` in the URL.

    The shared SchoolScopedMixin then makes another school's record a 404
    before any Faculty code runs. Services still check class and subject.
    """

    permission_classes = [IsFaculty]
    pagination_class = None
    schema = PlainJsonSchema()

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.teacher = current_teacher(request)
        if "pk" in kwargs and not self.get_queryset().filter(pk=kwargs["pk"]).exists():
            raise ApiError("not_found", 404)
