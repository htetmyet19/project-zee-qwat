from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.academics.models import Section
from apps.academics.selectors import current_academic_year
from apps.academics.serializers import OUTSIDE_YEAR, PersonOptionSerializer
from apps.accounts.models import Role, User
from apps.schools.api_base import SchoolScopedFieldsMixin, SchoolScopedSerializer

from .models import Enrollment, Student

ADMISSION_NO_TAKEN = "A student with this admission number already exists."
DOB_IN_FUTURE = "Date of birth can't be in the future."
ALREADY_ENROLLED = "This student is already enrolled in this year."
ROLL_NO_TAKEN = "This roll number is already used in this section."
SECTION_OTHER_YEAR = "Choose a section in the same academic year."
STUDENT_INACTIVE = "Activate this student before enrolling them."
LEFT_BEFORE_START = "The leaving date can't be before the start date."


def _value(attrs, instance, name):
    """The value being saved: the sent one, else the stored one (PATCH), else None."""
    if name in attrs:
        return attrs[name]
    return getattr(instance, name) if instance is not None else None


def _others(queryset, instance):
    return queryset.exclude(pk=instance.pk) if instance is not None else queryset


class StudentEnrollmentSerializer(serializers.ModelSerializer):
    """The enrolment embedded in a student row (read only)."""

    section_name = serializers.CharField(source="section.display_name", read_only=True)
    section_name_my = serializers.CharField(source="section.display_name_my", read_only=True)
    grade = serializers.IntegerField(source="section.grade_id", read_only=True)

    class Meta:
        model = Enrollment
        fields = [
            "id", "academic_year", "section", "section_name", "section_name_my", "grade",
            "roll_no", "start_date", "end_date",
        ]
        read_only_fields = fields


class StudentSerializer(SchoolScopedSerializer):
    user = PersonOptionSerializer(read_only=True)
    enrollment = serializers.SerializerMethodField()

    class Meta:
        model = Student
        fields = [
            "id", "admission_no", "full_name", "name_my", "date_of_birth", "gender",
            "admission_date", "is_active", "user", "enrollment",
        ]
        validators = []

    @extend_schema_field(StudentEnrollmentSerializer(allow_null=True))
    def get_enrollment(self, obj):
        """The enrolment in the selected year (``StudentViewSet`` prefetches it), else the current year."""
        prefetched = getattr(obj, "year_enrollments", None)
        if prefetched is not None:
            enrollment = prefetched[0] if prefetched else None
        else:  # create and action responses don't go through get_queryset
            enrollment = (
                obj.enrollments.filter(academic_year=current_academic_year(obj.school))
                .select_related("section__grade")
                .first()
            )
        return StudentEnrollmentSerializer(enrollment).data if enrollment is not None else None

    def validate(self, attrs):
        errors = {}
        if "admission_no" in attrs:
            students = Student.objects.filter(school=self.school, admission_no=attrs["admission_no"])
            if _others(students, self.instance).exists():
                errors["admission_no"] = [ADMISSION_NO_TAKEN]
        if "date_of_birth" in attrs and attrs["date_of_birth"] > timezone.localdate():
            errors["date_of_birth"] = [DOB_IN_FUTURE]
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class EnrollmentSerializer(SchoolScopedSerializer):
    section_name = serializers.CharField(source="section.display_name", read_only=True)
    section_name_my = serializers.CharField(source="section.display_name_my", read_only=True)
    student_name = serializers.CharField(source="student.full_name", read_only=True)

    class Meta:
        model = Enrollment
        fields = [
            "id", "academic_year", "section", "student", "roll_no", "start_date", "end_date",
            "section_name", "section_name_my", "student_name",
        ]
        read_only_fields = ["academic_year"]
        extra_kwargs = {
            "roll_no": {"min_value": 1},
            "start_date": {"required": False},  # defaults in validate()
        }
        validators = []

    def get_fields(self):
        fields = super().get_fields()
        if self.instance is not None:  # the student is fixed after create
            fields["student"] = serializers.PrimaryKeyRelatedField(read_only=True)
        return fields

    def school_querysets(self, school):
        return {
            "section": Section.objects.filter(school=school),
            "student": Student.objects.filter(school=school),
        }

    def validate(self, attrs):
        instance = self.instance
        section = _value(attrs, instance, "section")
        year = section.academic_year
        attrs["academic_year"] = year
        student = attrs["student"] if instance is None else instance.student
        # Create only: a deactivated student's enrolment can still be edited or marked as left.
        if instance is None and not student.is_active:
            raise serializers.ValidationError({"student": [STUDENT_INACTIVE]})
        if instance is not None and year.pk != instance.academic_year_id:
            raise serializers.ValidationError({"section": [SECTION_OTHER_YEAR]})
        enrolled = Enrollment.objects.filter(student=student, academic_year=year)
        if _others(enrolled, instance).exists():
            raise serializers.ValidationError({"student": [ALREADY_ENROLLED]})
        roll_no = _value(attrs, instance, "roll_no")
        if roll_no is not None:
            taken = Enrollment.objects.filter(section=section, roll_no=roll_no)
            if _others(taken, instance).exists():
                raise serializers.ValidationError({"roll_no": [ROLL_NO_TAKEN]})
        if instance is None and "start_date" not in attrs:
            today = timezone.localdate()
            attrs["start_date"] = today if year.start_date <= today <= year.end_date else year.start_date
        start = _value(attrs, instance, "start_date")
        end = _value(attrs, instance, "end_date")
        if not year.start_date <= start <= year.end_date:
            raise serializers.ValidationError({"start_date": [OUTSIDE_YEAR]})
        if end is not None and end > year.end_date:
            raise serializers.ValidationError({"end_date": [OUTSIDE_YEAR]})
        if end is not None and end < start:
            raise serializers.ValidationError({"end_date": [LEFT_BEFORE_START]})
        return attrs


class LinkAccountSerializer(SchoolScopedFieldsMixin, serializers.Serializer):
    """The link-account body. Whether the account is already linked is checked by the service."""

    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())

    def school_querysets(self, school):
        return {"user": User.objects.filter(school=school, role=Role.STUDENT, is_active=True)}
