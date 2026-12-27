"""Academic rules that span more than one row."""

from datetime import date

from django.db import transaction
from django.db.models import Q

from apps.audit.models import AuditAction
from apps.audit.services import record_audit
from apps.schools.api_base import RuleError
from apps.schools.models import School

from .models import AcademicYear, CurriculumEntry, Grade, Subject, TeachingAssignment

CURRICULUM_HAS_TEACHERS = "Remove the teacher assignments for the removed subjects first."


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
    """True when new dates ``start``..``end`` would leave a term or an enrolment outside.

    Enrolments are read through the reverse relation ``year.enrollments``, so this
    app never imports the students app.
    """
    if year.terms.filter(Q(start_date__lt=start) | Q(end_date__gt=end)).exists():
        return True
    return year.enrollments.filter(
        Q(start_date__lt=start) | Q(start_date__gt=end) | Q(end_date__gt=end)
    ).exists()


def term_overlaps(
    year: AcademicYear, start: date, end: date, exclude_id: int | None = None
) -> bool:
    """True when another term of ``year`` shares at least one day with ``start``..``end``."""
    terms = year.terms.filter(start_date__lte=end, end_date__gte=start)
    if exclude_id is not None:
        terms = terms.exclude(pk=exclude_id)
    return terms.exists()


def set_curriculum(
    *, actor, year: AcademicYear, grade: Grade, subjects: list[Subject], ip: str | None = None
) -> list[int]:
    """Replace the subjects ``grade`` takes in ``year``; return the sorted subject ids.

    A subject that still has a teacher assignment in this grade's sections this
    year can't be removed (``RuleError``). Audits ``curriculum.updated`` on the
    grade with subject names, and writes no entry when the set is unchanged.
    """
    with transaction.atomic():
        entries = CurriculumEntry.objects.filter(academic_year=year, grade=grade)
        before = {entry.subject_id: entry.subject for entry in entries.select_related("subject")}
        after = {subject.pk: subject for subject in subjects}
        removed = before.keys() - after.keys()
        added = after.keys() - before.keys()
        if removed and TeachingAssignment.objects.filter(
            academic_year=year, section__grade=grade, subject_id__in=removed
        ).exists():
            raise RuleError(CURRICULUM_HAS_TEACHERS)
        if removed:
            entries.filter(subject_id__in=removed).delete()
        CurriculumEntry.objects.bulk_create(
            CurriculumEntry(school=year.school, academic_year=year, grade=grade, subject=after[pk])
            for pk in sorted(added)
        )
        if removed or added:
            record_audit(
                school=year.school,
                actor=actor,
                action=AuditAction.CURRICULUM_UPDATED,
                target=grade,
                changes={
                    "academic_year": [year.name, year.name],
                    "subjects": [
                        sorted(subject.name for subject in before.values()),
                        sorted(subject.name for subject in after.values()),
                    ],
                },
                ip=ip,
            )
    return sorted(after)
