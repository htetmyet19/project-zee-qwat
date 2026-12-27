from rest_framework import serializers

from apps.schools.api_base import RuleError, SchoolScopedSerializer

from .models import AcademicYear, Grade, Term
from .services import dates_exclude_records, term_overlaps

YEAR_NAME_TAKEN = "An academic year with this name already exists."
END_BEFORE_START = "End date must be after the start date."
YEAR_DATES_EXCLUDE_RECORDS = "Some terms or enrolments fall outside these dates. Change them first."
OUTSIDE_YEAR = "Dates must be inside the academic year."
TERM_NAME_TAKEN = "This year already has a term with this name."
TERM_OVERLAP = "This term overlaps another term in this year."
GRADE_NAME_TAKEN = "A grade with this name already exists."


def _value(attrs, instance, name):
    """The value being saved: the sent one, else the stored one (PATCH), else None."""
    if name in attrs:
        return attrs[name]
    return getattr(instance, name) if instance is not None else None


def _others(queryset, instance):
    return queryset.exclude(pk=instance.pk) if instance is not None else queryset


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
