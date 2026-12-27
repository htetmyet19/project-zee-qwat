"""How Finance reads the students of the Admin module. Finance never creates or changes them."""
from django.db.models import Prefetch, Q

from apps.students.models import Enrollment
from apps.students.selectors import current_enrollment


def with_class(path=""):
    """Prefetch this year's class of each student. `path` leads to the student, for example "student__"."""
    now = Enrollment.objects.filter(academic_year__is_current=True).select_related("section__grade")
    return Prefetch(f"{path}enrollments", now, to_attr="this_year")


def class_of(student):
    """The student's section this year, or None when the student has no class."""
    rows = student.this_year if hasattr(student, "this_year") else [current_enrollment(student)]
    return rows[0].section if rows and rows[0] else None


def in_grade(queryset, grade, path=""):
    # Both conditions are in one filter, so they speak about the same enrolment.
    return queryset.filter(Q(**{f"{path}enrollments__section__grade": grade, f"{path}enrollments__academic_year__is_current": True}))
