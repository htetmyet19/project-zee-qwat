"""Academic demo data for ``seed_demo``: years, terms, grades, sections, subjects,
curriculum, teaching assignments, students and enrolments.

Idempotent: every row is matched on its natural key with ``update_or_create`` (or
``get_or_create``), so a second run updates the same rows. Each seeded school's
2026–2027 year is made its only current year again, which undoes an e2e run or a
manual change. Writes no audit entries (it's seed data, not an admin's action).

Before each upsert it releases anything an admin's edits left holding a seeded
value, so a re-seed never hits a unique constraint: another subject keeping a
seeded code loses its code, another student record linked to a seeded login
(student1–12) is unlinked, and another enrolment holding a seeded roll number in
a seeded section loses its roll number. A re-seed therefore resets the seeded
academic rows of the demo schools; rows an admin added are kept.

Every Burmese name below is marked for review by a native speaker.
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
from apps.students.models import Enrollment, Gender, Student

CURRENT_YEAR = ("2026–2027", date(2026, 6, 1), date(2027, 3, 31))
DEMO_YEARS = [("2025–2026", date(2025, 6, 1), date(2026, 3, 31)), CURRENT_YEAR]

DEMO_TERMS = [
    ("Term 1", "ပထမ စာသင်ကာလ", date(2026, 6, 1), date(2026, 9, 30)),  # Burmese: native review pending
    ("Term 2", "ဒုတိယ စာသင်ကာလ", date(2026, 10, 1), date(2026, 12, 31)),  # Burmese: native review pending
    ("Term 3", "တတိယ စာသင်ကာလ", date(2027, 1, 1), date(2027, 3, 31)),  # Burmese: native review pending
]

# (name, order, name_my)
DEMO_GRADES = [
    ("KG", 0, "သူငယ်တန်း"),  # Burmese: native review pending
    ("Grade 1", 1, "ပထမတန်း"),  # Burmese: native review pending
    ("Grade 2", 2, "ဒုတိယတန်း"),  # Burmese: native review pending
    ("Grade 3", 3, "တတိယတန်း"),  # Burmese: native review pending
    ("Grade 4", 4, "စတုတ္ထတန်း"),  # Burmese: native review pending
    ("Grade 5", 5, "ပဉ္စမတန်း"),  # Burmese: native review pending
]
SECTION_NAMES = ["A", "B"]

# (name, code, name_my)
DEMO_SUBJECTS = [
    ("Myanmar", "MYA", "မြန်မာစာ"),  # Burmese: native review pending
    ("English", "ENG", "အင်္ဂလိပ်စာ"),  # Burmese: native review pending
    ("Mathematics", "MAT", "သင်္ချာ"),  # Burmese: native review pending
    ("Science", "SCI", "သိပ္ပံ"),  # Burmese: native review pending
    ("Social Studies", "SOC", "လူမှုရေး"),  # Burmese: native review pending
    ("Art", "ART", "အနုပညာ"),  # Burmese: native review pending
    ("Music", "MUS", "ဂီတ"),  # Burmese: native review pending
    ("Physical Education", "PE", "ကာယပညာ"),  # Burmese: native review pending
]
KG_SUBJECTS = ["Myanmar", "English", "Mathematics", "Art", "Music"]

# Subject name -> index into the ``teachers`` list (teacher1 is index 0).
SUBJECT_TEACHER = {
    "Myanmar": 0,
    "Social Studies": 0,
    "English": 1,
    "Art": 1,
    "Mathematics": 2,
    "Music": 2,
    "Science": 3,
    "Physical Education": 3,
}

# Students 13–20 have no login; the first 12 take their names from the student accounts.
UNLINKED_STUDENT_NAMES = [
    "Min Khant",
    "Shwe Yi",
    "Thant Zin",
    "Ei Mon",
    "Myo Min",
    "Zin Mar",
    "Lin Htet",
    "Khin Lay",
]
DEMO_STUDENT_COUNT = 20
MID_YEAR_JOINER_START = date(2026, 11, 2)  # DPS-0020

NORTH_SUBJECTS = [("Myanmar", "MYA"), ("English", "ENG")]
NORTH_STUDENTS = [("NDS-0001", "Kyaw Kyaw", Gender.MALE), ("NDS-0002", "Hla Hla", Gender.FEMALE)]

SUMMARY = (
    f"Academic setup: demo {len(DEMO_YEARS)} years, {len(DEMO_TERMS)} terms, "
    f"{len(DEMO_GRADES) * len(SECTION_NAMES)} sections, {len(DEMO_SUBJECTS)} subjects, "
    f"{DEMO_STUDENT_COUNT} students; north {len(NORTH_STUDENTS)} students; e2e 1 year."
)


def seed_academics(demo, north, e2e, teachers, student_users) -> None:
    """Create or refresh the academic demo data. ``teachers`` are teacher1–4 and
    ``student_users`` are student1–12 of the demo school, in that order.
    """
    _seed_demo(demo, teachers, student_users)
    _seed_north(north)
    _set_current(e2e)


def _set_current(school) -> AcademicYear:
    """Make 2026–2027 the school's only current year, creating it if needed."""
    name, start, end = CURRENT_YEAR
    year, _ = AcademicYear.objects.update_or_create(
        school=school, name=name, defaults={"start_date": start, "end_date": end}
    )
    # Unset the others first: at most one current year per school.
    AcademicYear.objects.filter(school=school).exclude(pk=year.pk).update(is_current=False)
    AcademicYear.objects.filter(pk=year.pk).update(is_current=True)
    year.is_current = True
    return year


def _seed_demo(school, teachers, student_users):
    for name, start, end in DEMO_YEARS:
        AcademicYear.objects.update_or_create(
            school=school, name=name, defaults={"start_date": start, "end_date": end}
        )
    year = _set_current(school)

    for name, name_my, start, end in DEMO_TERMS:
        Term.objects.update_or_create(
            academic_year=year,
            name=name,
            defaults={"school": school, "name_my": name_my, "start_date": start, "end_date": end},
        )

    grades = []
    for name, order, name_my in DEMO_GRADES:
        grade, _ = Grade.objects.update_or_create(
            school=school, name=name, defaults={"order": order, "name_my": name_my}
        )
        grades.append(grade)

    subjects = {}
    for name, code, name_my in DEMO_SUBJECTS:
        subjects[name] = _subject(school, name, code, name_my=name_my)

    # Section j, in model order (grade order, then name), gets teachers[j % 4] and Room 101 + j.
    sections = []
    for grade in grades:
        for name in SECTION_NAMES:
            j = len(sections)
            section, _ = Section.objects.update_or_create(
                academic_year=year,
                grade=grade,
                name=name,
                defaults={
                    "school": school,
                    "class_teacher": teachers[j % 4],
                    "room": f"Room {101 + j}",
                },
            )
            sections.append(section)

    curriculum = {}
    for grade in grades:
        names = KG_SUBJECTS if grade.order == 0 else [s[0] for s in DEMO_SUBJECTS]
        curriculum[grade.pk] = [subjects[n] for n in names]
        for subject in curriculum[grade.pk]:
            CurriculumEntry.objects.get_or_create(
                academic_year=year, grade=grade, subject=subject, defaults={"school": school}
            )

    for section in sections:
        for subject in curriculum[section.grade_id]:
            TeachingAssignment.objects.update_or_create(
                section=section,
                subject=subject,
                defaults={
                    "school": school,
                    "academic_year": year,
                    "teacher": teachers[SUBJECT_TEACHER[subject.name]],
                },
            )

    names = [u.full_name for u in student_users] + UNLINKED_STUDENT_NAMES
    for i in range(DEMO_STUDENT_COUNT):
        section = sections[i % len(sections)]
        admission_no = f"DPS-{i + 1:04d}"
        user = student_users[i] if i < len(student_users) else None
        if user is not None:
            # The login may have been relinked to another record: free it first.
            Student.objects.filter(user=user).exclude(
                school=school, admission_no=admission_no
            ).update(user=None)
        student, _ = Student.objects.update_or_create(
            school=school,
            admission_no=admission_no,
            defaults={
                "full_name": names[i],
                "gender": Gender.MALE if i % 2 == 0 else Gender.FEMALE,
                "date_of_birth": date(2021 - section.grade.order, i % 12 + 1, 15),
                "admission_date": date(2026, 5, 4 + i) if i < 10 else None,
                "user": user,
                "is_active": True,
            },
        )
        start = MID_YEAR_JOINER_START if i == 19 else year.start_date
        _enrol(student, section, roll_no=i // 12 + 1, start=start)


def _seed_north(school):
    year = _set_current(school)
    grade, _ = Grade.objects.update_or_create(school=school, name="Grade 1", defaults={"order": 1})
    section, _ = Section.objects.update_or_create(
        academic_year=year, grade=grade, name="A", defaults={"school": school}
    )
    for name, code in NORTH_SUBJECTS:
        subject = _subject(school, name, code)
        CurriculumEntry.objects.get_or_create(
            academic_year=year, grade=grade, subject=subject, defaults={"school": school}
        )
    for i, (admission_no, full_name, gender) in enumerate(NORTH_STUDENTS):
        student, _ = Student.objects.update_or_create(
            school=school,
            admission_no=admission_no,
            defaults={
                "full_name": full_name,
                "gender": gender,
                "date_of_birth": date(2021 - grade.order, i + 1, 15),
                "is_active": True,
            },
        )
        _enrol(student, section, roll_no=i + 1, start=year.start_date)


def _subject(school, name, code, **defaults) -> Subject:
    """Upsert a seeded subject by name. Another subject keeping ``code`` (e.g. one
    renamed by an admin) loses its code first.
    """
    Subject.objects.filter(school=school, code=code).exclude(name=name).update(code="")
    subject, _ = Subject.objects.update_or_create(
        school=school, name=name, defaults={"code": code, **defaults}
    )
    return subject


def _enrol(student, section, *, roll_no, start):
    """One enrolment per student per year, on roll from ``start`` with no leaving date.
    Another enrolment holding ``roll_no`` in ``section`` loses its roll number first.
    """
    Enrollment.objects.filter(section=section, roll_no=roll_no).exclude(student=student).update(
        roll_no=None
    )
    Enrollment.objects.update_or_create(
        student=student,
        academic_year=section.academic_year,
        defaults={
            "school": student.school,
            "section": section,
            "roll_no": roll_no,
            "start_date": start,
            "end_date": None,
        },
    )
