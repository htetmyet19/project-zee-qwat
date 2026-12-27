from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.audit.request import get_client_ip
from apps.schools.api_base import AuditedSchoolViewSet, ReferencePagination, RuleError, int_param

from .models import AcademicYear, Grade, Term
from .serializers import (
    END_BEFORE_START,
    GRADE_NAME_TAKEN,
    TERM_NAME_TAKEN,
    TERM_OVERLAP,
    YEAR_NAME_TAKEN,
    AcademicYearSerializer,
    GradeSerializer,
    TermSerializer,
)
from .services import set_current_year, term_overlaps

DELETE_CURRENT_YEAR = "You can't delete the current academic year."


class AcademicYearViewSet(AuditedSchoolViewSet):
    """The school's academic years, newest first. ``is_current`` changes only through set-current."""

    queryset = AcademicYear.objects.order_by("-start_date", "id")
    serializer_class = AcademicYearSerializer
    pagination_class = ReferencePagination
    audit_name = "academic_year"
    audit_fields = ("name", "name_my", "start_date", "end_date")
    integrity_messages = {"academic_year_name_unique": YEAR_NAME_TAKEN}

    @extend_schema(request=None, responses=AcademicYearSerializer)
    @action(detail=True, methods=["post"], url_path="set-current")
    def set_current(self, request, pk=None):
        year = set_current_year(actor=request.user, year=self.get_object(), ip=get_client_ip(request))
        return Response(self.get_serializer(year).data)

    def perform_destroy(self, instance):
        if instance.is_current:
            raise RuleError(DELETE_CURRENT_YEAR)
        super().perform_destroy(instance)


@extend_schema_view(list=extend_schema(parameters=[OpenApiParameter("academic_year", int)]))
class TermViewSet(AuditedSchoolViewSet):
    """Terms of the school's years, by start date. ``academic_year`` is fixed after create."""

    queryset = Term.objects.order_by("start_date", "id")
    serializer_class = TermSerializer
    pagination_class = ReferencePagination
    audit_name = "term"
    audit_fields = ("academic_year", "name", "name_my", "start_date", "end_date")
    integrity_messages = {
        "term_name_unique_in_year": TERM_NAME_TAKEN,
        "term_start_before_end": END_BEFORE_START,
    }

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        if self.action == "list":
            year_id = int_param(self.request, "academic_year")
            if year_id is not None:
                queryset = queryset.filter(academic_year_id=year_id)
        return queryset

    def before_save(self, serializer):
        """Lock the year and re-check overlap: two requests may both have passed validation."""
        data, instance = serializer.validated_data, serializer.instance
        year = data["academic_year"] if instance is None else instance.academic_year
        start = data.get("start_date", instance.start_date if instance else None)
        end = data.get("end_date", instance.end_date if instance else None)
        AcademicYear.objects.select_for_update().get(pk=year.pk)
        if term_overlaps(year, start, end, exclude_id=instance.pk if instance else None):
            raise RuleError(TERM_OVERLAP)


class GradeViewSet(AuditedSchoolViewSet):
    """The school's grades, by ``order`` then name."""

    queryset = Grade.objects.order_by("order", "name")
    serializer_class = GradeSerializer
    pagination_class = ReferencePagination
    audit_name = "grade"
    audit_fields = ("name", "name_my", "order")
    integrity_messages = {"grade_name_unique": GRADE_NAME_TAKEN}
