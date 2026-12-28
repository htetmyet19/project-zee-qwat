from django.db.models import F, Prefetch, Q
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.academics.models import AcademicYear
from apps.academics.selectors import current_academic_year
from apps.academics.serializers import PersonOptionSerializer
from apps.accounts.models import Role, User
from apps.audit.request import get_client_ip
from apps.schools.api_base import AuditedSchoolViewSet, ReferencePagination, int_param

from . import services
from .models import Enrollment, Guardian, GuardianLink, Student
from .phone import phone_search_fragment
from .serializers import (
    ADMISSION_NO_TAKEN,
    ALREADY_ENROLLED,
    GUARDIAN_ALREADY_LINKED,
    LEFT_BEFORE_START,
    PAYER_RACE,
    ROLL_NO_TAKEN,
    EnrollmentSerializer,
    GuardianLinkSerializer,
    GuardianSerializer,
    LinkAccountSerializer,
    LinkGuardianAccountSerializer,
    StudentSerializer,
    school_guardian_links,
)

STATUS_CHOICES = {"active": True, "inactive": False}
STATUS_ERROR = "Choose one of: active, inactive."


@extend_schema_view(
    list=extend_schema(
        parameters=[
            OpenApiParameter("search", str),
            OpenApiParameter("grade", int),
            OpenApiParameter("section", int),
            OpenApiParameter("academic_year", int),
            OpenApiParameter("status", str, enum=list(STATUS_CHOICES)),
        ]
    ),
    retrieve=extend_schema(parameters=[OpenApiParameter("academic_year", int)]),
)
class StudentViewSet(AuditedSchoolViewSet):
    """Student records by name. Each row embeds its enrolment in the selected year.

    The year is ``?academic_year=`` (an id of this school; any other id gives no
    rows), else the current year.
    """

    queryset = Student.objects.all()
    serializer_class = StudentSerializer
    audit_name = "student"
    audit_fields = (
        "admission_no", "full_name", "name_my", "date_of_birth", "gender", "admission_date",
        "is_active",
    )
    integrity_messages = {"student_admission_no_unique": ADMISSION_NO_TAKEN}

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema run: anonymous, no school
            return Student.objects.none()
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        school_id = self._user_school_id()
        if school_id is None:
            return queryset
        year_id = int_param(self.request, "academic_year")
        if year_id is not None:
            year = AcademicYear.objects.filter(school_id=school_id, pk=year_id).first()
            if year is None:
                return queryset.none()
        else:
            year = current_academic_year(self.request.user.school)
        year_enrollments = (
            Enrollment.objects.filter(academic_year=year).select_related("section__grade")
            if year is not None
            else Enrollment.objects.none()
        )
        queryset = queryset.select_related("user").prefetch_related(
            Prefetch("enrollments", queryset=year_enrollments, to_attr="year_enrollments")
        )
        if self.action == "list":
            queryset = self._filter_list(queryset, year)
        return queryset.order_by("full_name", "admission_no", "id")

    def _filter_list(self, queryset, year):
        params = self.request.query_params
        status_value = params.get("status")
        if status_value:
            if status_value not in STATUS_CHOICES:
                raise ValidationError({"status": [STATUS_ERROR]})
            queryset = queryset.filter(is_active=STATUS_CHOICES[status_value])
        search = params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(admission_no__icontains=search)
                | Q(full_name__icontains=search)
                | Q(name_my__icontains=search)
            )
        # One filter() call, so grade and section match the same enrolment row.
        enrolment_filter = {}
        grade_id = int_param(self.request, "grade")
        if grade_id is not None:
            enrolment_filter["enrollments__section__grade_id"] = grade_id
        section_id = int_param(self.request, "section")
        if section_id is not None:
            enrolment_filter["enrollments__section_id"] = section_id
        if enrolment_filter:
            if year is None:
                return queryset.none()
            queryset = queryset.filter(enrollments__academic_year=year, **enrolment_filter)
        return queryset

    @extend_schema(request=LinkAccountSerializer, responses=StudentSerializer)
    @action(detail=True, methods=["post"], url_path="link-account")
    def link_account(self, request, pk=None):
        student = self.get_object()  # before the body: another school's id is 404
        body = LinkAccountSerializer(data=request.data, context=self.get_serializer_context())
        body.is_valid(raise_exception=True)
        student = services.link_account(
            actor=request.user,
            student=student,
            user=body.validated_data["user"],
            ip=get_client_ip(request),
        )
        return Response(self.get_serializer(student).data)

    @extend_schema(request=None, responses=StudentSerializer)
    @action(detail=True, methods=["post"], url_path="unlink-account")
    def unlink_account(self, request, pk=None):
        student = services.unlink_account(
            actor=request.user, student=self.get_object(), ip=get_client_ip(request)
        )
        return Response(self.get_serializer(student).data)

    @extend_schema(responses=PersonOptionSerializer(many=True))
    @action(detail=False, methods=["get"], url_path="account-options", pagination_class=None)
    def account_options(self, request):
        """Active student logins of this school that no student record uses yet."""
        users = User.objects.filter(
            school=request.user.school,
            role=Role.STUDENT,
            is_active=True,
            student_record__isnull=True,
        ).order_by("full_name", "email")
        return Response(PersonOptionSerializer(users, many=True).data)


@extend_schema_view(
    list=extend_schema(
        parameters=[OpenApiParameter("academic_year", int), OpenApiParameter("section", int)]
    )
)
class EnrollmentViewSet(AuditedSchoolViewSet):
    """Enrolments by section, roll number (blank last), then student name."""

    queryset = Enrollment.objects.select_related("section__grade", "student").order_by(
        "section", F("roll_no").asc(nulls_last=True), "student__full_name", "id"
    )
    serializer_class = EnrollmentSerializer
    audit_name = "enrollment"
    audit_fields = ("academic_year", "section", "student", "roll_no", "start_date", "end_date")
    integrity_messages = {
        "one_enrollment_per_student_per_year": ALREADY_ENROLLED,
        "roll_no_unique_in_section": ROLL_NO_TAKEN,
        "enrollment_end_not_before_start": LEFT_BEFORE_START,
    }

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        if self.action == "list":
            for name in ("academic_year", "section"):
                value = int_param(self.request, name)
                if value is not None:
                    queryset = queryset.filter(**{f"{name}_id": value})
        return queryset


@extend_schema_view(list=extend_schema(parameters=[OpenApiParameter("search", str)]))
class GuardianViewSet(AuditedSchoolViewSet):
    """Guardians by name, then phone. Each row lists the guardian's students in this school."""

    queryset = Guardian.objects.all()
    serializer_class = GuardianSerializer
    audit_name = "guardian"
    audit_fields = services.GUARDIAN_AUDIT_FIELDS

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema run: anonymous, no school
            return Guardian.objects.none()
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        school_id = self._user_school_id()
        if school_id is None:
            return queryset
        queryset = queryset.select_related("user").prefetch_related(
            Prefetch("links", queryset=school_guardian_links(school_id))
        )
        if self.action == "list":
            search = self.request.query_params.get("search", "").strip()
            if search:
                match = (
                    Q(full_name__icontains=search)
                    | Q(name_my__icontains=search)
                    | Q(email__icontains=search)
                )
                fragment = phone_search_fragment(search)
                if fragment:
                    match |= Q(phone__icontains=fragment)
                queryset = queryset.filter(match)
        return queryset.order_by("full_name", "phone", "id")

    @extend_schema(request=LinkGuardianAccountSerializer, responses=GuardianSerializer)
    @action(detail=True, methods=["post"], url_path="link-account")
    def link_account(self, request, pk=None):
        guardian = self.get_object()  # before the body: another school's id is 404
        body = LinkGuardianAccountSerializer(data=request.data, context=self.get_serializer_context())
        body.is_valid(raise_exception=True)
        guardian = services.link_guardian_account(
            actor=request.user,
            guardian=guardian,
            user=body.validated_data["user"],
            ip=get_client_ip(request),
        )
        return Response(self.get_serializer(guardian).data)

    @extend_schema(request=None, responses=GuardianSerializer)
    @action(detail=True, methods=["post"], url_path="unlink-account")
    def unlink_account(self, request, pk=None):
        guardian = services.unlink_guardian_account(
            actor=request.user, guardian=self.get_object(), ip=get_client_ip(request)
        )
        return Response(self.get_serializer(guardian).data)

    @extend_schema(responses=PersonOptionSerializer(many=True))
    @action(detail=False, methods=["get"], url_path="account-options", pagination_class=None)
    def account_options(self, request):
        """Active parent logins of this school that no guardian uses yet."""
        users = User.objects.filter(
            school=request.user.school,
            role=Role.PARENT,
            is_active=True,
            guardian_record__isnull=True,
        ).order_by("full_name", "email")
        return Response(PersonOptionSerializer(users, many=True).data)


@extend_schema_view(
    list=extend_schema(parameters=[OpenApiParameter("student", int), OpenApiParameter("guardian", int)])
)
class GuardianLinkViewSet(AuditedSchoolViewSet):
    """Guardian links, the fee payer first, then by guardian name. Deleting one unlinks."""

    queryset = GuardianLink.objects.all()
    serializer_class = GuardianLinkSerializer
    pagination_class = ReferencePagination
    audit_name = "guardian_link"
    audit_fields = ("student", "guardian", "relation", "pays_fees", "teachers_may_contact")
    integrity_messages = {
        "guardian_link_unique": GUARDIAN_ALREADY_LINKED,
        "one_fee_payer_per_student": PAYER_RACE,
    }

    def get_queryset(self):
        queryset = super().get_queryset()  # SchoolScopedMixin: own school only
        school_id = self._user_school_id()
        if school_id is None:
            return queryset
        # other_students reads this prefetch: a fixed number of queries, this school's links only.
        queryset = queryset.select_related("guardian__user", "student").prefetch_related(
            Prefetch("guardian__links", queryset=school_guardian_links(school_id))
        )
        if self.action == "list":
            for name in ("student", "guardian"):
                value = int_param(self.request, name)
                if value is not None:
                    queryset = queryset.filter(**{f"{name}_id": value})
        return queryset.order_by("-pays_fees", "guardian__full_name", "guardian__phone", "id")

    def before_save(self, serializer):
        """Create a ``new_guardian`` and move the fee payer, inside the save's transaction."""
        data = serializer.validated_data
        ip = get_client_ip(self.request)
        new_guardian = data.pop("new_guardian", None)
        if new_guardian is not None:
            data["guardian"] = services.create_guardian(
                actor=self.request.user, school=self.request.user.school, data=new_guardian, ip=ip
            )
        if data.get("pays_fees"):
            link = serializer.instance
            services.move_fee_payer(
                actor=self.request.user,
                student=data["student"] if link is None else link.student,
                keep=link,
                ip=ip,
            )
