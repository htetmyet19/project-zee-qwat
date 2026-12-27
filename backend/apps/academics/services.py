"""Academic rules that span more than one row."""

from datetime import date

from django.db import transaction
from django.db.models import Q

from apps.audit.models import AuditAction
from apps.audit.services import record_audit
from apps.schools.models import School

from .models import AcademicYear


def set_current_year(*, actor, year: AcademicYear, ip: str | None = None) -> AcademicYear:
    """Make ``year`` its school's current year and unset the others.

    The school row is locked first, so two requests setting different years run
    one after the other and exactly one year stays current. Already current: no
    change and no audit entry.
    """
    with transaction.atomic():
        school = School.objects.select_for_update().get(pk=year.school_id)
        year.refresh_from_db(fields=["is_current"])  # re-read under the lock
        if year.is_current:
            return year
        AcademicYear.objects.filter(school=school, is_current=True).update(is_current=False)
        year.is_current = True
        year.save(update_fields=["is_current"])
        record_audit(
            school=school,
            actor=actor,
            action=AuditAction.ACADEMIC_YEAR_SET_CURRENT,
            target=year,
            changes={"is_current": [False, True]},
            ip=ip,
        )
    return year


def dates_exclude_records(year: AcademicYear, start: date, end: date) -> bool:
    """True when new dates ``start``..``end`` would leave one of the year's terms outside."""
    return year.terms.filter(Q(start_date__lt=start) | Q(end_date__gt=end)).exists()


def term_overlaps(
    year: AcademicYear, start: date, end: date, exclude_id: int | None = None
) -> bool:
    """True when another term of ``year`` shares at least one day with ``start``..``end``."""
    terms = year.terms.filter(start_date__lte=end, end_date__gte=start)
    if exclude_id is not None:
        terms = terms.exclude(pk=exclude_id)
    return terms.exists()
