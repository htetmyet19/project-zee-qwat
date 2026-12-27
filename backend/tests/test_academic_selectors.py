from datetime import date

from academic_factories import assign, make_grade, make_section, make_subject, make_term, make_year
from django.utils import timezone

from apps.academics.selectors import (
    assignment_for,
    current_academic_year,
    current_term,
    sections_for_teacher,
    teacher_assignments,
    terms_for_year,
)


def test_current_academic_year_is_per_school(school, other_school):
    assert current_academic_year(school) is None
    year = make_year(school); make_year(other_school)
    assert current_academic_year(school) == year


def test_teacher_assignments_default_to_current_year(school, make_user):
    t = make_user("t1@demo.test"); grade, mat = make_grade(school), make_subject(school)
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    for y in (cur, prev):
        assign(make_section(y, grade), mat, t)
    assert [a.academic_year for a in teacher_assignments(t)] == [cur]
    assert [a.academic_year for a in teacher_assignments(t, year=prev)] == [prev]


def test_teacher_assignments_empty_without_current_year(school, make_user):
    assert list(teacher_assignments(make_user("t1@demo.test"))) == []


def test_sections_for_teacher_includes_class_sections_once(school, make_user):
    t = make_user("t1@demo.test"); year, grade = make_year(school), make_grade(school)
    a, b = make_section(year, grade, "A"), make_section(year, grade, "B", class_teacher=t)
    assign(a, make_subject(school), t); assign(a, make_subject(school, "Science", "SCI"), t)
    assert [s.display_name for s in sections_for_teacher(t)] == ["Grade 5 A", "Grade 5 B"]


def test_current_term_uses_the_current_year_and_the_date(school, other_school):
    assert current_term(school, on_date=date(2026, 7, 1)) is None                # no current year
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    t1 = make_term(year); t2 = make_term(year, "Term 2", date(2026, 10, 15), date(2026, 12, 31))
    make_term(prev, "Old", date(2025, 6, 1), date(2025, 9, 30))
    make_term(make_year(other_school), "Elsewhere", date(2026, 6, 1), date(2026, 9, 30))
    assert current_term(school, on_date=date(2026, 6, 1)) == t1
    assert current_term(school, on_date=date(2026, 9, 30)) == t1                 # the end date is inside the term
    assert current_term(school, on_date=date(2026, 10, 5)) is None               # between terms
    assert current_term(school, on_date=date(2025, 7, 1)) is None                # only the current year counts
    assert current_term(school, on_date=date(2026, 12, 31)) == t2


def test_current_term_defaults_to_today(school, monkeypatch):
    t1 = make_term(make_year(school))
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 7, 1))
    assert current_term(school) == t1


def test_terms_for_year_default_to_current_year(school, other_school):
    assert list(terms_for_year(school)) == []
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    t2 = make_term(year, "Term 2", date(2026, 10, 1), date(2026, 12, 31)); t1 = make_term(year)
    old = make_term(prev, "Old", date(2025, 6, 1), date(2025, 9, 30))
    assert list(terms_for_year(school)) == [t1, t2] and list(terms_for_year(school, year=prev)) == [old]
    assert list(terms_for_year(other_school, year=year)) == []                     # another school's year gives nothing


def test_assignment_for_checks_teacher_section_and_subject(school, other_school, make_user):
    t, other = make_user("t1@demo.test"), make_user("t2@demo.test")
    year, grade = make_year(school), make_grade(school)
    a_sec, b_sec = make_section(year, grade, "A"), make_section(year, grade, "B", class_teacher=t)
    mat, sci = make_subject(school), make_subject(school, "Science", "SCI")
    a = assign(a_sec, mat, t); assign(a_sec, sci, other)
    assert assignment_for(t, a_sec, mat) == a
    assert assignment_for(t, a_sec, sci) is None              # someone else teaches it
    assert assignment_for(t, b_sec, mat) is None              # class teacher, but not assigned the subject
    assert assignment_for(make_user("x@other.test", school=other_school), a_sec, mat) is None
