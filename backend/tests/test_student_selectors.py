from datetime import date

from academic_factories import assign, enrol, make_grade, make_section, make_student, make_subject, make_year
from django.utils import timezone

from apps.accounts.models import Role
from apps.students.models import Enrollment
from apps.students.selectors import (
    admission_year,
    current_enrollment,
    enrolled_student_count,
    student_for_user,
    students_for_teacher,
    students_in_grade,
    students_in_section,
    teacher_can_see_student,
)


def test_current_enrollment_defaults_to_current_year(school):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade, s = make_grade(school), make_student(school)
    e_prev, e_cur = enrol(s, make_section(prev, grade)), enrol(s, make_section(cur, grade))
    assert current_enrollment(s) == e_cur and current_enrollment(s, year=prev) == e_prev


def test_current_enrollment_includes_a_student_who_left_and_none_without_a_year(school):
    s = make_student(school)
    assert current_enrollment(s) is None                                  # no current year
    e = enrol(s, make_section(make_year(school), make_grade(school)), end_date=date(2026, 7, 31))
    assert current_enrollment(s) == e


def test_students_in_section_active_only_by_roll_then_name(school):
    sec = make_section(make_year(school), make_grade(school))
    for no, name, roll, active in [("1", "Zaw", 2, True), ("2", "Aye", None, True), ("3", "Min", 1, True), ("4", "Off", 3, False)]:
        enrol(make_student(school, f"DPS-{no}", name, is_active=active), sec, roll_no=roll)
    assert [s.full_name for s in students_in_section(sec)] == ["Min", "Zaw", "Aye"]


def test_student_for_user(school, make_user):
    linked, free = make_user("s1@demo.test", role=Role.STUDENT), make_user("s2@demo.test", role=Role.STUDENT)
    s = make_student(school, user=linked)
    assert student_for_user(linked) == s and student_for_user(free) is None


def test_students_in_section_current_list_and_on_date(school, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    sec = make_section(make_year(school), make_grade(school))
    enrol(make_student(school, "DPS-1", "Aye"), sec)                                                   # from 1 Jun 2026
    enrol(make_student(school, "DPS-2", "Kyaw"), sec, start_date=date(2027, 1, 5))                     # joins later
    enrol(make_student(school, "DPS-3", "Mya"), sec, end_date=date(2026, 10, 31))                      # left before today
    enrol(make_student(school, "DPS-4", "Nu"), sec, end_date=date(2026, 11, 2))                        # leaves today: still on roll
    enrol(make_student(school, "DPS-5", "Off", is_active=False), sec, end_date=date(2026, 7, 31))    # left, then deactivated
    names = lambda **kw: [s.full_name for s in students_in_section(sec, **kw)]
    assert names() == ["Aye", "Kyaw", "Nu"]                          # no date: the current list; start dates ignored
    assert names(on_date=date(2026, 7, 1)) == ["Aye", "Mya", "Nu", "Off"]   # a date: who was on roll; is_active ignored
    assert names(on_date=date(2027, 1, 5)) == ["Aye", "Kyaw"]
    assert names(on_date=date(2026, 5, 31)) == []                    # before the year starts
    assert names(on_date=date(2027, 3, 31)) == ["Aye", "Kyaw"]       # the year's last day: open enrolments on roll
    assert names(on_date=date(2027, 4, 1)) == []                     # after the year ends: nobody, even with no end date


def test_students_in_section_has_no_duplicates_across_years(school):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    s = make_student(school); sec = make_section(cur, make_grade(school))
    enrol(s, make_section(prev, make_grade(school, "Grade 4", 4)), roll_no=9); enrol(s, sec, roll_no=1)
    assert list(students_in_section(sec)) == [s]


def test_students_in_section_annotates_the_roll_in_this_section(school):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    s = make_student(school); sec = make_section(cur, make_grade(school))
    enrol(s, make_section(prev, make_grade(school, "Grade 4", 4)), roll_no=9); enrol(s, sec, roll_no=1)
    assert [x.roll for x in students_in_section(sec)] == [1]


def test_students_in_grade_across_sections(school, other_school, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g5, g1 = make_grade(school), make_grade(school, "Grade 1", 1)
    enrol(make_student(school, "DPS-1", "Zaw"), make_section(cur, g5, "A"))
    enrol(make_student(school, "DPS-2", "Aye"), make_section(cur, g5, "B"))
    enrol(make_student(school, "DPS-3", "Min"), make_section(cur, g1, "A"))
    enrol(make_student(school, "DPS-4", "Old"), make_section(prev, g5, "A"))
    enrol(make_student(school, "DPS-5", "Left"), make_section(cur, g5, "C"), end_date=date(2026, 6, 30))
    names = lambda **kw: [s.full_name for s in students_in_grade(g5, **kw)]
    assert names() == ["Aye", "Zaw"]
    assert names(on_date=date(2026, 6, 15)) == ["Aye", "Left", "Zaw"]
    assert names(year=prev) == ["Old"]
    assert names(year=prev, on_date=date(2026, 3, 31)) == ["Old"]    # the year's last day
    assert names(year=prev, on_date=date(2026, 7, 1)) == []          # after that year: its open enrolment is off roll
    assert list(students_in_grade(make_grade(other_school))) == []      # no current year there


def test_admission_year_is_the_earliest_enrolment_year(school):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade, s = make_grade(school), make_student(school)
    assert admission_year(s) is None
    enrol(s, make_section(cur, grade)); assert admission_year(s) == cur
    enrol(s, make_section(prev, grade)); assert admission_year(s) == prev


def teacher_setup(school, make_user):
    t = make_user("t1@demo.test"); year, grade = make_year(school), make_grade(school)
    taught, homeroom, other = make_section(year, grade, "A"), make_section(year, grade, "B", class_teacher=t), make_section(year, grade, "C")
    assign(taught, make_subject(school), t)
    s_taught, s_home, s_other = (make_student(school, f"DPS-{i}", n) for i, n in [(1, "Aye"), (2, "Kyaw"), (3, "Mya")])
    enrol(s_taught, taught); enrol(s_home, homeroom); enrol(s_other, other)
    return t, s_taught, s_home, s_other


def test_teacher_sees_students_they_teach_or_are_class_teacher_of(school, make_user):
    t, s_taught, s_home, s_other = teacher_setup(school, make_user)
    assert [s.full_name for s in students_for_teacher(t)] == ["Aye", "Kyaw"]
    assert [teacher_can_see_student(t, s) for s in (s_taught, s_home, s_other)] == [True, True, False]


def test_students_for_teacher_lists_each_student_once(school, make_user):
    t, s_taught, _, _ = teacher_setup(school, make_user)
    # Class teacher of the section they also teach a second subject in: still one row.
    taught = Enrollment.objects.get(student=s_taught).section
    taught.class_teacher = t; taught.save()
    assign(taught, make_subject(school, "Science", "SCI"), t)
    assert [s.full_name for s in students_for_teacher(t)] == ["Aye", "Kyaw"]


def test_teacher_access_keeps_students_who_left_and_follows_the_year(school, make_user):
    t, s_taught, _, _ = teacher_setup(school, make_user)
    Enrollment.objects.filter(student=s_taught).update(end_date=date(2026, 7, 31))
    assert teacher_can_see_student(t, s_taught) and s_taught in students_for_teacher(t)
    prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    assert not teacher_can_see_student(t, s_taught, year=prev) and list(students_for_teacher(t, year=prev)) == []


def test_teacher_access_never_crosses_schools(school, other_school, make_user):
    t, *_ = teacher_setup(school, make_user)
    foreign = make_student(other_school)
    # bad data the API would refuse: another school's section with this teacher as class teacher
    enrol(foreign, make_section(make_year(other_school), make_grade(other_school), class_teacher=t))
    assert not teacher_can_see_student(t, foreign) and foreign not in students_for_teacher(t)


def test_enrolled_student_count(school, other_school, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    assert enrolled_student_count(school) == 0                            # no current year
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade = make_grade(school); sec = make_section(cur, grade)
    enrol(make_student(school, "DPS-1"), sec)
    enrol(make_student(school, "DPS-2"), sec, start_date=date(2027, 1, 5))            # joins later: counted
    enrol(make_student(school, "DPS-3"), sec, end_date=date(2026, 10, 31))            # left: not counted
    enrol(make_student(school, "DPS-4", is_active=False), sec)                        # inactive: not counted
    enrol(make_student(school, "DPS-5"), make_section(prev, grade))
    enrol(make_student(other_school), make_section(make_year(other_school), make_grade(other_school)))
    assert enrolled_student_count(school) == 2 and enrolled_student_count(school, year=prev) == 1
