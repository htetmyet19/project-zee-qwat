"""Read helpers for academic data. Every one filters by school."""

from django.db.models import QuerySet

from apps.accounts.models import Role, User

from .models import AcademicYear


def current_academic_year(school) -> AcademicYear | None:
    """The school's year with ``is_current=True``, or None when no year is current."""
    return AcademicYear.objects.filter(school=school, is_current=True).first()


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
