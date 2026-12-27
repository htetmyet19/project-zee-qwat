from rest_framework import serializers

from apps.accounts.models import User
from apps.schools.api_base import RuleError, SchoolScopedFieldsMixin, SchoolScopedSerializer

from .models import (
    AcademicYear,
    CurriculumEntry,
    Grade,
    Section,
    Subject,
    TeachingAssignment,
    Term,
)
from .selectors import teacher_choices
from .services import dates_exclude_records, term_overlaps

YEAR_NAME_TAKEN = "An academic year with this name already exists."
END_BEFORE_START = "End date must be after the start date."
YEAR_DATES_EXCLUDE_RECORDS = "Some terms or enrolments fall outside these dates. Change them first."
OUTSIDE_YEAR = "Dates must be inside the academic year."
TERM_NAME_TAKEN = "This year already has a term with this name."
TERM_OVERLAP = "This term overlaps another term in this year."
GRADE_NAME_TAKEN = "A grade with this name already exists."
SECTION_NAME_TAKEN = "This grade already has a section with this name in this year."
SUBJECT_NAME_TAKEN = "A subject with this name already exists."
SUBJECT_CODE_TAKEN = "A subject with this code already exists."
NOT_IN_CURRICULUM = "This subject isn't in this grade's curriculum for this year."
SUBJECT_HAS_TEACHER = "This subject already has a teacher in this section."


def _value(attrs, instance, name):
    """The value being saved: the sent one, else the stored one (PATCH), else None."""
    if name in attrs:
        return attrs[name]
    return getattr(instance, name) if instance is not None else None


def _others(queryset, instance):
    return queryset.exclude(pk=instance.pk) if instance is not None else queryset


class BurmeseNameField(serializers.CharField):
    """Read-only Burmese label of the object at ``source``: its ``name_my``, else its ``name``."""

    def __init__(self, **kwargs):
        super().__init__(read_only=True, **kwargs)

    def to_representation(self, value):
        return value.name_my or value.name


class PersonOptionSerializer(serializers.ModelSerializer):
    """A user in a picker (teacher options, student account options)."""

    class Meta:
        model = User
        fields = ["id", "full_name", "email"]
        read_only_fields = fields


class AcademicYearSerializer(SchoolScopedSerializer):
    class Meta:
        model = AcademicYear
        fields = ["id", "name", "name_my", "start_date", "end_date", "is_current"]
        read_only_fields = ["is_current"]
        validators = []

    def validate(self, attrs):
        start = _value(attrs, self.instance, "start_date")
        end = _value(attrs, self.instance, "end_date")
        errors = {}
        if "name" in attrs:
            years = AcademicYear.objects.filter(school=self.school, name=attrs["name"])
            if _others(years, self.instance).exists():
                errors["name"] = [YEAR_NAME_TAKEN]
        if end <= start:
            errors["end_date"] = [END_BEFORE_START]
        if errors:
            raise serializers.ValidationError(errors)
        instance = self.instance
        dates_changed = instance is not None and (start, end) != (instance.start_date, instance.end_date)
        if dates_changed and dates_exclude_records(instance, start, end):
            raise RuleError(YEAR_DATES_EXCLUDE_RECORDS)
        return attrs


class TermSerializer(SchoolScopedSerializer):
    class Meta:
        model = Term
        fields = ["id", "academic_year", "name", "name_my", "start_date", "end_date"]
        validators = []

    def get_fields(self):
        fields = super().get_fields()
        if self.instance is not None:  # the year is fixed after create
            fields["academic_year"] = serializers.PrimaryKeyRelatedField(read_only=True)
        return fields

    def school_querysets(self, school):
        return {"academic_year": AcademicYear.objects.filter(school=school)}

    def validate(self, attrs):
        year = _value(attrs, self.instance, "academic_year")
        start = _value(attrs, self.instance, "start_date")
        end = _value(attrs, self.instance, "end_date")
        if end <= start:
            raise serializers.ValidationError({"end_date": [END_BEFORE_START]})
        if not year.start_date <= start <= year.end_date:
            raise serializers.ValidationError({"start_date": [OUTSIDE_YEAR]})
        if not year.start_date <= end <= year.end_date:
            raise serializers.ValidationError({"end_date": [OUTSIDE_YEAR]})
        name = _value(attrs, self.instance, "name")
        if _others(year.terms.filter(name=name), self.instance).exists():
            raise serializers.ValidationError({"name": [TERM_NAME_TAKEN]})
        exclude_id = self.instance.pk if self.instance is not None else None
        if term_overlaps(year, start, end, exclude_id=exclude_id):
            raise serializers.ValidationError({"start_date": [TERM_OVERLAP]})
        return attrs


class GradeSerializer(SchoolScopedSerializer):
    class Meta:
        model = Grade
        fields = ["id", "name", "name_my", "order"]
        validators = []

    def validate(self, attrs):
        if "name" in attrs:
            grades = Grade.objects.filter(school=self.school, name=attrs["name"])
            if _others(grades, self.instance).exists():
                raise serializers.ValidationError({"name": [GRADE_NAME_TAKEN]})
        return attrs


class SectionSerializer(SchoolScopedSerializer):
    grade_name = serializers.CharField(source="grade.name", read_only=True)
    grade_name_my = BurmeseNameField(source="grade")
    # allow_null: with no class teacher the key is still sent, as null.
    class_teacher_name = serializers.CharField(
        source="class_teacher.full_name", read_only=True, allow_null=True
    )
    class_teacher_is_active = serializers.BooleanField(
        source="class_teacher.is_active", read_only=True, allow_null=True
    )
    display_name = serializers.CharField(read_only=True)
    display_name_my = serializers.CharField(read_only=True)

    class Meta:
        model = Section
        fields = [
            "id", "academic_year", "grade", "name", "name_my", "room", "class_teacher",
            "grade_name", "grade_name_my", "class_teacher_name", "class_teacher_is_active",
            "display_name", "display_name_my",
        ]
        validators = []

    def get_fields(self):
        fields = super().get_fields()
        if self.instance is not None:  # year and grade are fixed after create
            fields["academic_year"] = serializers.PrimaryKeyRelatedField(read_only=True)
            fields["grade"] = serializers.PrimaryKeyRelatedField(read_only=True)
        return fields

    def school_querysets(self, school):
        # On PATCH the section's current class teacher may be re-sent even if now inactive.
        current = self.instance.class_teacher if isinstance(self.instance, Section) else None
        return {
            "academic_year": AcademicYear.objects.filter(school=school),
            "grade": Grade.objects.filter(school=school),
            "class_teacher": teacher_choices(school, current),
        }

    def validate(self, attrs):
        if "name" in attrs:
            sections = Section.objects.filter(
                academic_year=_value(attrs, self.instance, "academic_year"),
                grade=_value(attrs, self.instance, "grade"),
                name=attrs["name"],
            )
            if _others(sections, self.instance).exists():
                raise serializers.ValidationError({"name": [SECTION_NAME_TAKEN]})
        return attrs


class SubjectSerializer(SchoolScopedSerializer):
    class Meta:
        model = Subject
        fields = ["id", "name", "name_my", "code"]
        validators = []

    def validate(self, attrs):
        subjects = _others(Subject.objects.filter(school=self.school), self.instance)
        errors = {}
        if "name" in attrs and subjects.filter(name=attrs["name"]).exists():
            errors["name"] = [SUBJECT_NAME_TAKEN]
        if attrs.get("code") and subjects.filter(code=attrs["code"]).exists():
            errors["code"] = [SUBJECT_CODE_TAKEN]
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class CurriculumEntrySerializer(serializers.ModelSerializer):
    """A curriculum row (read only; the set is changed through ``CurriculumSetSerializer``)."""

    subject_name = serializers.CharField(source="subject.name", read_only=True)
    subject_name_my = BurmeseNameField(source="subject")

    class Meta:
        model = CurriculumEntry
        fields = ["id", "academic_year", "grade", "subject", "subject_name", "subject_name_my"]
        read_only_fields = fields


class CurriculumSetSerializer(SchoolScopedFieldsMixin, serializers.Serializer):
    """The PUT body: the whole subject set of one grade in one year."""

    academic_year = serializers.PrimaryKeyRelatedField(queryset=AcademicYear.objects.all())
    grade = serializers.PrimaryKeyRelatedField(queryset=Grade.objects.all())
    subjects = serializers.PrimaryKeyRelatedField(many=True, queryset=Subject.objects.all())

    def school_querysets(self, school):
        return {
            "academic_year": AcademicYear.objects.filter(school=school),
            "grade": Grade.objects.filter(school=school),
            "subjects": Subject.objects.filter(school=school),
        }


class TeachingAssignmentSerializer(SchoolScopedSerializer):
    """Who teaches a subject in a section. The year always comes from the section."""

    section_name = serializers.CharField(source="section.display_name", read_only=True)
    section_name_my = serializers.CharField(source="section.display_name_my", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    subject_name_my = BurmeseNameField(source="subject")
    teacher_name = serializers.CharField(source="teacher.full_name", read_only=True)
    teacher_is_active = serializers.BooleanField(source="teacher.is_active", read_only=True)

    class Meta:
        model = TeachingAssignment
        fields = [
            "id", "academic_year", "section", "subject", "teacher",
            "section_name", "section_name_my", "subject_name", "subject_name_my",
            "teacher_name", "teacher_is_active",
        ]
        read_only_fields = ["academic_year"]
        validators = []

    def school_querysets(self, school):
        # On PATCH the assignment's current teacher may be re-sent even if now inactive.
        current = self.instance.teacher if isinstance(self.instance, TeachingAssignment) else None
        return {
            "section": Section.objects.filter(school=school),
            "subject": Subject.objects.filter(school=school),
            "teacher": teacher_choices(school, current),
        }

    def validate(self, attrs):
        section = _value(attrs, self.instance, "section")
        subject = _value(attrs, self.instance, "subject")
        attrs["academic_year"] = section.academic_year
        in_curriculum = CurriculumEntry.objects.filter(
            academic_year=section.academic_year, grade=section.grade, subject=subject
        ).exists()
        if not in_curriculum:
            raise serializers.ValidationError({"subject": [NOT_IN_CURRICULUM]})
        taken = TeachingAssignment.objects.filter(section=section, subject=subject)
        if _others(taken, self.instance).exists():
            raise serializers.ValidationError({"subject": [SUBJECT_HAS_TEACHER]})
        return attrs
