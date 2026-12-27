"""Read helpers for academic data. Every one filters by school."""

from datetime import date

from django.db.models import Q, QuerySet
from django.utils import timezone

from apps.accounts.models import Role, User

from .models import AcademicYear, Section, TeachingAssignment, Term


def current_academic_year(school) -> AcademicYear | None:
    """The school's year with ``is_current=True``, or None when no year is current."""
    return AcademicYear.objects.filter(school=school, is_current=True).first()


def current_term(school, on_date: date | None = None) -> Term | None:
    """The current year's term that contains ``on_date`` (default: today).

    None when the school has no current year, or the date falls between terms or
    outside the year. Terms of other years never count.
    """
    year = current_academic_year(school)
    if year is None:
        return None
    day = on_date or timezone.localdate()
    return Term.objects.filter(
        school=school, academic_year=year, start_date__lte=day, end_date__gte=day
    ).first()


def terms_for_year(school, year: AcademicYear | None = None) -> QuerySet[Term]:
    """The terms of ``year`` (default: the current year), by start date; none without a year."""
    year = year or current_academic_year(school)
    if year is None:
        return Term.objects.none()
    return Term.objects.filter(school=school, academic_year=year).order_by("start_date", "id")


def eligible_teachers(school) -> QuerySet[User]:
    """Active faculty of ``school``, by full name: who may be given a class or a subject."""
    return User.objects.filter(role=Role.FACULTY, is_active=True, school=school).order_by(
        "full_name", "id"
    )


def teacher_choices(school, current: User | None = None) -> QuerySet[User]:
    """The teachers a serializer accepts: ``eligible_teachers``, plus ``current`` if given.

    ``current`` is the record's present teacher. Adding it lets a PATCH re-send an
    unchanged teacher who has since been deactivated; any other teacher must still
    be active faculty. ``current`` counts only when it belongs to ``school``.
    """
    eligible = eligible_teachers(school)
    if current is None:
        return eligible
    return eligible | User.objects.filter(pk=current.pk, school=school)


def teacher_assignments(user, year: AcademicYear | None = None) -> QuerySet[TeachingAssignment]:
    """What ``user`` teaches in ``year`` (default: the current year), by section then subject.

    Empty when there is no year.
    """
    year = year or current_academic_year(user.school)
    if year is None:
        return TeachingAssignment.objects.none()
    return (
        TeachingAssignment.objects.filter(school=user.school, teacher=user, academic_year=year)
        .select_related("section__grade", "subject")
        .order_by("section", "subject__name", "id")
    )


def sections_for_teacher(user, year: AcademicYear | None = None) -> QuerySet[Section]:
    """The teacher rule: sections of ``year`` (default: current) where ``user`` teaches a
    subject or is the class teacher. Each section once, in the model's order.
    """
    year = year or current_academic_year(user.school)
    if year is None:
        return Section.objects.none()
    return (
        Section.objects.filter(school=user.school, academic_year=year)
        .filter(Q(teaching_assignments__teacher=user) | Q(class_teacher=user))
        .select_related("grade")
        .distinct()
    )


def assignment_for(user, section, subject) -> TeachingAssignment | None:
    """``user``'s assignment to teach ``subject`` in ``section``, or None.

    The section fixes the year, so there is no current-year check. Being the class
    teacher alone gives no rights to a subject.
    """
    return TeachingAssignment.objects.filter(
        school=user.school, teacher=user, section=section, subject=subject
    ).first()
