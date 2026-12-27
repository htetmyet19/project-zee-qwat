from datetime import date

import pytest
from academic_factories import (
    add_curriculum,
    make_grade,
    make_section,
    make_subject,
    make_term,
    make_year,
)
from django.db import IntegrityError
from django.db.models import ProtectedError

from apps.academics.models import AcademicYear, Grade, Section, Subject, TeachingAssignment


def test_only_one_current_year_per_school(school, other_school):
    make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=True)
    make_year(other_school, is_current=True)  # each school has its own current year
    with pytest.raises(IntegrityError):
        make_year(school, is_current=True)


def test_year_must_start_before_it_ends(school):
    with pytest.raises(IntegrityError):
        make_year(school, start=date(2027, 3, 31), end=date(2026, 6, 1))


def test_grade_and_subject_names_are_unique_per_school_only(school, other_school):
    make_grade(school)
    make_grade(other_school)
    make_subject(school)
    make_subject(other_school)
    with pytest.raises(IntegrityError):
        make_grade(school)


def test_subject_code_unique_only_when_set(school):
    make_subject(school, "Art", "")
    make_subject(school, "Music", "")
    make_subject(school)
    with pytest.raises(IntegrityError):
        make_subject(school, "Maths 2", "MAT")


def test_section_name_unique_per_year_and_grade(school):
    year, grade = make_year(school), make_grade(school)
    make_section(year, grade, "A")
    make_section(year, make_grade(school, "Grade 6", 6), "A")
    with pytest.raises(IntegrityError):
        make_section(year, grade, "A")


def test_one_teacher_per_section_subject(school, make_user):
    year, grade, subject = make_year(school), make_grade(school), make_subject(school)
    section = make_section(year, grade)
    TeachingAssignment.objects.create(
        school=school, academic_year=year, section=section, subject=subject,
        teacher=make_user("t1@demo.test"),
    )
    with pytest.raises(IntegrityError):
        TeachingAssignment.objects.create(
            school=school, academic_year=year, section=section, subject=subject,
            teacher=make_user("t2@demo.test"),
        )


def test_used_year_grade_and_subject_are_protected(school):
    year, grade, subject = make_year(school), make_grade(school), make_subject(school)
    make_section(year, grade)
    add_curriculum(year, grade, subject)
    for obj in (year, grade, subject):
        with pytest.raises(ProtectedError):
            obj.delete()


def test_section_display_name(school):
    assert make_section(make_year(school), make_grade(school)).display_name == "Grade 5 A"


def test_section_display_name_my_falls_back_per_part(school):
    year = make_year(school)
    plain = make_section(year, make_grade(school))
    burmese = make_section(year, make_grade(school, "Grade 6", 6, name_my="ဆဋ္ဌမတန်း"), "B")
    assert plain.display_name_my == "Grade 5 A"
    assert (burmese.display_name, burmese.display_name_my) == ("Grade 6 B", "ဆဋ္ဌမတန်း B")


def test_new_optional_fields_default_blank_in_the_model(school):
    year = AcademicYear.objects.create(
        school=school, name="2026–2027", start_date=date(2026, 6, 1), end_date=date(2027, 3, 31)
    )
    grade = Grade.objects.create(school=school, name="Grade 5", order=5)
    section = Section.objects.create(school=school, academic_year=year, grade=grade, name="A")
    subject = Subject.objects.create(school=school, name="Art")
    assert (year.name_my, grade.name_my, section.name_my, section.room, subject.name_my) == (
        "", "", "", "", "",
    )


def test_term_name_unique_per_year_only(school):
    year = make_year(school)
    prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    make_term(year)
    make_term(prev, start=date(2025, 6, 1), end=date(2025, 9, 30))
    with pytest.raises(IntegrityError):
        make_term(year, start=date(2026, 10, 1), end=date(2026, 12, 31))


def test_term_must_start_before_it_ends(school):
    with pytest.raises(IntegrityError):
        make_term(make_year(school), start=date(2026, 9, 30), end=date(2026, 6, 1))


def test_terms_sort_by_start_and_protect_their_year(school):
    year = make_year(school, is_current=False)
    t2 = make_term(year, "Term 2", date(2026, 10, 1), date(2026, 12, 31))
    t1 = make_term(year)
    assert list(year.terms.all()) == [t1, t2]
    with pytest.raises(ProtectedError):
        year.delete()
