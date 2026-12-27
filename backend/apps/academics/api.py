from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import generics
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import Role, User
from apps.accounts.permissions import IsSchoolAdmin
from apps.audit.request import get_client_ip
from apps.schools.api_base import (
    AuditedSchoolViewSet,
    ReferencePagination,
    RuleError,
    RuleErrorMixin,
    int_param,
)
from apps.schools.tenancy import SchoolScopedMixin

from .models import (
    AcademicYear,
    CurriculumEntry,
    Grade,
    Section,
    Subject,
    TeachingAssignment,
    Term,
)
from .serializers import (
    END_BEFORE_START,
    GRADE_NAME_TAKEN,
    SECTION_NAME_TAKEN,
    SUBJECT_CODE_TAKEN,
    SUBJECT_HAS_TEACHER,
    SUBJECT_NAME_TAKEN,
    TERM_NAME_TAKEN,
    TERM_OVERLAP,
    YEAR_NAME_TAKEN,
    AcademicYearSerializer,
    CurriculumEntrySerializer,
    CurriculumSetSerializer,
    GradeSerializer,
    PersonOptionSerializer,
    SectionSerializer,
    SubjectSerializer,
    TeachingAssignmentSerializer,
    TermSerializer,
)
from .services import set_current_year, set_curriculum, term_overlaps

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


def _filter_by_int_params(queryset, request, *names):
    """Filter ``<name>_id`` by each whole-number query parameter that is sent."""
    for name in names:
        value = int_param(request, name)
        if value is not None:
            queryset = queryset.filter(**{f"{name}_id": value})
    return queryset


@extend_schema_view(
    list=extend_schema(
        parameters=[OpenApiParameter("academic_year", int), OpenApiParameter("grade", int)]
    )
)
class SectionViewSet(AuditedSchoolViewSet):
    """Sections by grade order, grade name, then name. Year and grade are fixed after create."""

    queryset = Section.objects.select_related("grade", "class_teacher").order_by(
        "grade__order", "grade__name", "name", "id"
    )
    serializer_class = SectionSerializer
    pagination_class = ReferencePagination
    audit_name = "section"
    audit_fields = ("academic_year", "grade", "name", "name_my", "room", "class_teacher")
    integrity_messages = {"section_unique_in_year": SECTION_NAME_TAKEN}

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        if self.action == "list":
            queryset = _filter_by_int_params(queryset, self.request, "academic_year", "grade")
        return queryset


class SubjectViewSet(AuditedSchoolViewSet):
    """The school's subjects, by name. ``code`` may be blank; a non-blank code is unique."""

    queryset = Subject.objects.order_by("name", "id")
    serializer_class = SubjectSerializer
    pagination_class = ReferencePagination
    audit_name = "subject"
    audit_fields = ("name", "name_my", "code")
    integrity_messages = {
        "subject_name_unique": SUBJECT_NAME_TAKEN,
        "subject_code_unique": SUBJECT_CODE_TAKEN,
    }


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter("academic_year", int),
            OpenApiParameter("section", int),
            OpenApiParameter("teacher", int),
        ]
    )
)
class TeachingAssignmentViewSet(AuditedSchoolViewSet):
    """Who teaches each subject in each section, by section then subject name (one page).

    ``academic_year`` is never sent: the serializer takes it from the section.
    """

    queryset = TeachingAssignment.objects.select_related(
        "section__grade", "subject", "teacher"
    ).order_by("section", "subject__name", "id")
    serializer_class = TeachingAssignmentSerializer
    pagination_class = ReferencePagination
    audit_name = "teaching_assignment"
    audit_fields = ("academic_year", "section", "subject", "teacher")
    integrity_messages = {"one_teacher_per_section_subject": SUBJECT_HAS_TEACHER}

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        if self.action == "list":
            queryset = _filter_by_int_params(
                queryset, self.request, "academic_year", "section", "teacher"
            )
        return queryset


@extend_schema_view(
    get=extend_schema(
        parameters=[OpenApiParameter("academic_year", int), OpenApiParameter("grade", int)]
    )
)
class CurriculumView(SchoolScopedMixin, RuleErrorMixin, generics.ListAPIView):
    """GET lists curriculum rows (one reference page); PUT replaces one grade's set for a year."""

    queryset = CurriculumEntry.objects.select_related("grade", "subject").order_by(
        "grade__order", "grade__name", "subject__name", "id"
    )
    serializer_class = CurriculumEntrySerializer
    permission_classes = [IsSchoolAdmin]
    pagination_class = ReferencePagination

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        return _filter_by_int_params(queryset, self.request, "academic_year", "grade")

    @extend_schema(request=CurriculumSetSerializer, responses=CurriculumSetSerializer)
    def put(self, request, *args, **kwargs):
        serializer = CurriculumSetSerializer(data=request.data, context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        year, grade = serializer.validated_data["academic_year"], serializer.validated_data["grade"]
        subject_ids = set_curriculum(
            actor=request.user,
            year=year,
            grade=grade,
            subjects=serializer.validated_data["subjects"],
            ip=get_client_ip(request),
        )
        return Response({"academic_year": year.id, "grade": grade.id, "subjects": subject_ids})


class TeacherOptionsView(SchoolScopedMixin, generics.ListAPIView):
    """Active faculty of the school, by full name, as a plain array for the teacher pickers."""

    queryset = User.objects.filter(role=Role.FACULTY, is_active=True).order_by("full_name", "id")
    serializer_class = PersonOptionSerializer
    permission_classes = [IsSchoolAdmin]
    pagination_class = None
