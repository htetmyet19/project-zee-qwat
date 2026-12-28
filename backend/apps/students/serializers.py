from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.academics.models import Section
from apps.academics.selectors import current_academic_year
from apps.academics.serializers import OUTSIDE_YEAR, PersonOptionSerializer
from apps.accounts.models import Role, User
from apps.schools.api_base import SchoolScopedFieldsMixin, SchoolScopedSerializer

from .models import Enrollment, Guardian, GuardianLink, GuardianRelation, Student
from .phone import PHONE_INVALID, normalize_mm_phone

ADMISSION_NO_TAKEN = "A student with this admission number already exists."
DOB_IN_FUTURE = "Date of birth can't be in the future."
ALREADY_ENROLLED = "This student is already enrolled in this year."
ROLL_NO_TAKEN = "This roll number is already used in this section."
SECTION_OTHER_YEAR = "Choose a section in the same academic year."
STUDENT_INACTIVE = "Activate this student before enrolling them."
LEFT_BEFORE_START = "The leaving date can't be before the start date."
GUARDIAN_ALREADY_LINKED = "This guardian is already linked to this student."
CHOOSE_GUARDIAN = "Choose an existing guardian or enter a new one."
PAYER_RACE = "Another guardian was just made the fee payer. Reload and try again."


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


def school_guardian_links(school_id):
    """Guardian links of one school with their students, by student name then admission number."""
    return (
        GuardianLink.objects.filter(school_id=school_id)
        .select_related("student")
        .order_by("student__full_name", "student__admission_no")
    )


def _guardian_links(guardian):
    """The guardian's links in its school: the viewsets' ``links`` prefetch, else a query."""
    if "links" in getattr(guardian, "_prefetched_objects_cache", {}):
        return guardian.links.all()
    return school_guardian_links(guardian.school_id).filter(guardian=guardian)


class GuardianInputSerializer(serializers.ModelSerializer):
    """A guardian's own fields: the guardian form, and ``new_guardian`` when linking."""

    class Meta:
        model = Guardian
        fields = ["full_name", "name_my", "phone", "email"]
        validators = []

    def validate_phone(self, value):
        phone = normalize_mm_phone(value)
        if phone is None:
            raise serializers.ValidationError(PHONE_INVALID)
        return phone

    def validate_email(self, value):
        return value.lower()


class GuardianStudentSerializer(serializers.Serializer):
    """One of a guardian's students, with that link's choices (read only)."""

    id = serializers.IntegerField(source="student.id", read_only=True)
    full_name = serializers.CharField(source="student.full_name", read_only=True)
    name_my = serializers.CharField(source="student.name_my", read_only=True)
    admission_no = serializers.CharField(source="student.admission_no", read_only=True)
    is_active = serializers.BooleanField(source="student.is_active", read_only=True)
    relation = serializers.ChoiceField(choices=GuardianRelation.choices, read_only=True)
    pays_fees = serializers.BooleanField(read_only=True)
    teachers_may_contact = serializers.BooleanField(read_only=True)


class OtherStudentSerializer(serializers.ModelSerializer):
    """Another student linked to the same guardian (read only)."""

    class Meta:
        model = Student
        fields = ["id", "full_name", "name_my"]
        read_only_fields = fields


class GuardianDetailSerializer(serializers.ModelSerializer):
    """The guardian embedded in a link row (read only)."""

    user = PersonOptionSerializer(read_only=True)

    class Meta:
        model = Guardian
        fields = ["id", "full_name", "name_my", "phone", "email", "user"]
        read_only_fields = fields


class GuardianSerializer(SchoolScopedFieldsMixin, GuardianInputSerializer):
    """A guardian row. The login changes only through link-account and unlink-account."""

    user = PersonOptionSerializer(read_only=True)
    students = serializers.SerializerMethodField()

    class Meta(GuardianInputSerializer.Meta):
        fields = ["id", "full_name", "name_my", "phone", "email", "user", "students"]

    @extend_schema_field(GuardianStudentSerializer(many=True))
    def get_students(self, obj):
        return GuardianStudentSerializer(_guardian_links(obj), many=True).data


class GuardianLinkSerializer(SchoolScopedSerializer):
    """A link row. Create takes exactly one of ``guardian`` and ``new_guardian``."""

    guardian_detail = GuardianDetailSerializer(source="guardian", read_only=True)
    student_name = serializers.CharField(source="student.full_name", read_only=True)
    student_name_my = serializers.CharField(source="student.name_my", read_only=True)
    student_admission_no = serializers.CharField(source="student.admission_no", read_only=True)
    other_students = serializers.SerializerMethodField()
    new_guardian = GuardianInputSerializer(required=False, write_only=True)

    class Meta:
        model = GuardianLink
        fields = [
            "id", "student", "guardian", "relation", "pays_fees", "teachers_may_contact",
            "guardian_detail", "student_name", "student_name_my", "student_admission_no",
            "other_students", "new_guardian",
        ]
        extra_kwargs = {"guardian": {"required": False}}
        validators = []

    def get_fields(self):
        fields = super().get_fields()
        if self.instance is not None:  # the student and the guardian are fixed after create
            fields["student"] = serializers.PrimaryKeyRelatedField(read_only=True)
            fields["guardian"] = serializers.PrimaryKeyRelatedField(read_only=True)
            del fields["new_guardian"]
        return fields

    def school_querysets(self, school):
        return {
            "student": Student.objects.filter(school=school),
            "guardian": Guardian.objects.filter(school=school),
        }

    @extend_schema_field(OtherStudentSerializer(many=True))
    def get_other_students(self, obj):
        others = [link.student for link in _guardian_links(obj.guardian) if link.student_id != obj.student_id]
        return OtherStudentSerializer(others, many=True).data

    def validate(self, attrs):
        if self.instance is not None:
            return attrs
        guardian = attrs.get("guardian")
        if (guardian is None) == ("new_guardian" not in attrs):
            raise serializers.ValidationError({"guardian": [CHOOSE_GUARDIAN]})
        if guardian is not None and GuardianLink.objects.filter(student=attrs["student"], guardian=guardian).exists():
            raise serializers.ValidationError({"guardian": [GUARDIAN_ALREADY_LINKED]})
        return attrs


class LinkGuardianAccountSerializer(SchoolScopedFieldsMixin, serializers.Serializer):
    """The guardian link-account body. Whether the account is already linked is checked by the service."""

    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())

    def school_querysets(self, school):
        return {"user": User.objects.filter(school=school, role=Role.PARENT, is_active=True)}
