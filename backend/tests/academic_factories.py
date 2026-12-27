"""Academic test data. Factories write straight to the database and skip the API's checks.

Each factory takes `school` from its parent where it has one.
"""

from datetime import date

from apps.academics.models import (
    AcademicYear,
    CurriculumEntry,
    Grade,
    Section,
    Subject,
    TeachingAssignment,
    Term,
)


def make_year(
    school,
    name="2026–2027",
    start=date(2026, 6, 1),
    end=date(2027, 3, 31),
    is_current=True,
    name_my="",
):
    return AcademicYear.objects.create(
        school=school, name=name, name_my=name_my, start_date=start, end_date=end,
        is_current=is_current,
    )


def make_term(year, name="Term 1", start=date(2026, 6, 1), end=date(2026, 9, 30), name_my=""):
    return Term.objects.create(
        school=year.school, academic_year=year, name=name, name_my=name_my,
        start_date=start, end_date=end,
    )


def make_grade(school, name="Grade 5", order=5, name_my=""):
    return Grade.objects.create(school=school, name=name, order=order, name_my=name_my)


def make_section(year, grade, name="A", class_teacher=None, name_my="", room=""):
    return Section.objects.create(
        school=year.school, academic_year=year, grade=grade, name=name, name_my=name_my,
        room=room, class_teacher=class_teacher,
    )


def make_subject(school, name="Mathematics", code="MAT", name_my=""):
    return Subject.objects.create(school=school, name=name, code=code, name_my=name_my)


def add_curriculum(year, grade, *subjects):
    return [
        CurriculumEntry.objects.create(
            school=year.school, academic_year=year, grade=grade, subject=subject
        )
        for subject in subjects
    ]


def assign(section, subject, teacher):
    """Doesn't check the curriculum."""
    return TeachingAssignment.objects.create(
        school=section.school, academic_year=section.academic_year, section=section,
        subject=subject, teacher=teacher,
    )
