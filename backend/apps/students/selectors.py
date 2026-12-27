"""Read helpers for student records and enrolment. Every one filters by school.

The year defaults to the school's current year; with no year they return an
empty queryset, None, False or 0. "Today" is ``timezone.localdate()``.
"""

from datetime import date

from django.db.models import F, OuterRef, Q, QuerySet, Subquery
from django.utils import timezone

from apps.academics.models import AcademicYear
from apps.academics.selectors import current_academic_year, sections_for_teacher

from .models import Enrollment, Student


def _on_roll(enrollments: QuerySet[Enrollment], on_date: date | None) -> QuerySet[Enrollment]:
    """The one place the date rules live.

    - ``on_date=None``: the current list. Active students who haven't left before
      today (``end_date`` null or ``>= today``); ``start_date`` is ignored.
    - ``on_date=D``: on roll on D, which must also be inside the enrolment's year:
      ``start_date <= D <= coalesce(end_date, academic_year.end_date)``. A date
      after the year ends gives nobody, even for an enrolment with no end date.
      ``is_active`` is ignored.
    """
    if on_date is None:
        today = timezone.localdate()
        return enrollments.filter(student__is_active=True).filter(
            Q(end_date__isnull=True) | Q(end_date__gte=today)
        )
    return enrollments.filter(start_date__lte=on_date, academic_year__end_date__gte=on_date).filter(
        Q(end_date__isnull=True) | Q(end_date__gte=on_date)
    )


def current_enrollment(student, year: AcademicYear | None = None) -> Enrollment | None:
    """The student's enrolment in ``year`` (default: current), including one with an end date."""
    year = year or current_academic_year(student.school)
    if year is None:
        return None
    return (
        Enrollment.objects.filter(school=student.school, student=student, academic_year=year)
        .select_related("section__grade", "academic_year")
        .first()
    )


def students_in_section(section, on_date: date | None = None) -> QuerySet[Student]:
    """The class list of ``section``, by roll number (blank last), then name.

    Without a date: the current list (see ``_on_roll``). With a date: who was on
    roll that day. Each student is annotated with ``roll`` (their roll number here).
    """
    enrollments = Enrollment.objects.filter(section=section, school=section.school)
    roll = Enrollment.objects.filter(section=section, student=OuterRef("pk")).values("roll_no")[:1]
    return (
        Student.objects.filter(pk__in=_on_roll(enrollments, on_date).values("student"))
        .annotate(roll=Subquery(roll))
        .order_by(F("roll").asc(nulls_last=True), "full_name", "admission_no")
    )


def students_in_grade(
    grade, year: AcademicYear | None = None, on_date: date | None = None
) -> QuerySet[Student]:
    """Students of ``grade`` in ``year`` (default: current) across its sections, by name.

    Same date rules as ``students_in_section``. Empty when there is no year.
    """
    year = year or current_academic_year(grade.school)
    if year is None:
        return Student.objects.none()
    enrollments = Enrollment.objects.filter(
        school=grade.school, section__grade=grade, academic_year=year
    )
    return Student.objects.filter(pk__in=_on_roll(enrollments, on_date).values("student")).order_by(
        "full_name", "admission_no"
    )


def admission_year(student) -> AcademicYear | None:
    """The year of the student's earliest enrolment (by year start), or None if never
    enrolled. It doesn't read ``admission_date``.
    """
    first = (
        Enrollment.objects.filter(school=student.school, student=student)
        .select_related("academic_year")
        .order_by("academic_year__start_date")
        .first()
    )
    return first.academic_year if first else None


def _visible_enrollments(user, year: AcademicYear | None) -> QuerySet[Enrollment]:
    """Enrolments in ``year`` whose section is one of ``user``'s (the teacher rule).

    Dates and ``is_active`` are ignored, so a student who left stays visible.
    """
    sections = sections_for_teacher(user, year)
    return Enrollment.objects.filter(school=user.school, section__in=sections.values("pk"))


def teacher_can_see_student(user, student, year: AcademicYear | None = None) -> bool:
    """True when ``student`` is enrolled in ``year`` (default: current) in a section
    where ``user`` teaches a subject or is the class teacher. Never across schools.
    """
    if student.school_id != user.school_id:
        return False
    return _visible_enrollments(user, year).filter(student=student).exists()


def students_for_teacher(user, year: AcademicYear | None = None) -> QuerySet[Student]:
    """Exactly the students ``teacher_can_see_student`` allows, each once, by name.

    For a class list use ``students_in_section``.
    """
    return (
        Student.objects.filter(
            school=user.school, pk__in=_visible_enrollments(user, year).values("student")
        )
        .distinct()
        .order_by("full_name", "admission_no")
    )


def student_for_user(user) -> Student | None:
    """The student record linked to ``user``'s login, or None."""
    return Student.objects.filter(user=user, school=user.school).first()


def enrolled_student_count(school, year: AcademicYear | None = None) -> int:
    """Active students enrolled in ``year`` (default: current) who haven't left before
    today. 0 when there is no year.
    """
    year = year or current_academic_year(school)
    if year is None:
        return 0
    return _on_roll(Enrollment.objects.filter(school=school, academic_year=year), None).count()
