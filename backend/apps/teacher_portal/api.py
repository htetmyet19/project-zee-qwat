"""Base class for every Faculty endpoint: role check, school scope, teacher."""

from drf_spectacular.openapi import AutoSchema
from drf_spectacular.types import OpenApiTypes
from rest_framework.generics import GenericAPIView

from apps.accounts.models import Role
from apps.accounts.permissions import HasRole
from apps.audit.request import get_client_ip
from apps.schools.tenancy import SchoolScopedMixin

from .directory import Teacher
from .errors import ApiError


class IsFaculty(HasRole):
    allowed_roles = (Role.FACULTY,)


class PlainJsonSchema(AutoSchema):
    """These endpoints build JSON by hand; frontend/app/faculty/_lib/types.ts has the shapes."""

    def get_request_serializer(self):
        return OpenApiTypes.OBJECT if self.method in ("POST", "PUT", "PATCH") else None

    def get_response_serializers(self):
        if self.method == "GET" and self.view.returns_list:
            return {200: {"type": "array", "items": {"type": "object", "additionalProperties": {}}}}
        return OpenApiTypes.OBJECT

    def get_filter_backends(self):
        return []

    def get_operation_id(self):
        # "assignments/" and "assignments/<id>/" are both a plain GET, so they would share a name.
        name = super().get_operation_id()
        one_record = self.method == "GET" and self.path.endswith("}/")
        return f"{name}_one" if one_record else name


class FacultyView(SchoolScopedMixin, GenericAPIView):
    """Set `queryset` on views with a `pk` in the URL.

    The shared SchoolScopedMixin then makes another school's record a 404 before
    any Faculty code runs. The services still check class and subject.
    """

    returns_list = False  # for the API docs: GET answers with a list

    permission_classes = [IsFaculty]
    pagination_class = None
    schema = PlainJsonSchema()

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.teacher = Teacher(request.user, get_client_ip(request))
        if "pk" in kwargs and not self.get_queryset().filter(pk=kwargs["pk"]).exists():
            raise ApiError("not_found", 404)
