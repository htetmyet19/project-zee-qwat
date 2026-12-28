from rest_framework import generics
from rest_framework.response import Response

from apps.accounts.permissions import IsSchoolAdmin
from apps.audit.request import get_client_ip

from .selectors import school_settings
from .serializers import SchoolSettingsSerializer
from .services import update_school_settings


class SchoolSettingsView(generics.RetrieveUpdateAPIView):
    """GET and PATCH the signed-in admin's own school settings.

    A single object with no id in the URL: it is always ``request.user.school``
    (``IsSchoolAdmin`` guarantees one), so there is no queryset to scope.
    """

    serializer_class = SchoolSettingsSerializer
    permission_classes = [IsSchoolAdmin]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return school_settings(self.request.user.school)

    def patch(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.get_object(), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        # DRF nests the dotted source "school.name"; the service takes flat data.
        data = {**{k: v for k, v in vd.items() if k != "school"}, **({"name": vd["school"]["name"]} if "school" in vd else {})}
        row = update_school_settings(
            school=request.user.school, actor=request.user, ip=get_client_ip(request), data=data
        )
        return Response(self.get_serializer(row).data)
