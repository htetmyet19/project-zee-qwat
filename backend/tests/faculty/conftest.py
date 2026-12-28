"""One small school on Wednesday 2 December 2026, 09:10 in Yangon.

Daw Hnin teaches Mathematics in Grade 5 A and B and is the class teacher of 5 A.
U Min teaches English in 5 A and is the class teacher of 5 B.
"""

from datetime import date, time
from types import SimpleNamespace

import pytest
from academic_factories import (
    assign,
    enrol,
    make_grade,
    make_section,
    make_student,
    make_subject,
    make_term,
    make_year,
)
from freezegun import freeze_time
from rest_framework.test import APIClient

from apps.examinations.models import Exam, ExamPaper

NOW = "2026-12-02 02:40:00"  # UTC


@pytest.fixture(autouse=True)
def clock(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    # Every test makes several users, and nothing here is about passwords.
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    with freeze_time(NOW) as frozen:
        yield frozen


class Api:
    """Calls /api/teacher/ as one user and checks the status."""

    def __init__(self, user=None):
        self.client = APIClient()
        if user:
            self.client.force_login(user)

    def __call__(self, method, path, data=None, status=200):
        response = getattr(self.client, method)(f"/api/teacher/{path}", data, format="json")
        assert response.status_code == status, getattr(response, "data", response)
        return response.data

    def refused(self, method, path, code, status=400, data=None):
        body = self(method, path, data, status)
        assert body["code"] == code, body
        return body


@pytest.fixture
def api():
    return Api


@pytest.fixture
def world(school, other_school, make_user):
    year = make_year(school)
    make_term(year, "Term 1", date(2026, 6, 1), date(2026, 9, 30))
    term = make_term(year, "Term 2", date(2026, 10, 1), date(2026, 12, 31), name_my="ဒုတိယ စာသင်ကာလ")
    grade = make_grade(school, name_my="ပဉ္စမတန်း")
    hnin = make_user("hnin@demo.test", full_name="Daw Hnin")
    min_ = make_user("min@demo.test", full_name="U Min")
    a = make_section(year, grade, "A", class_teacher=hnin, room="101")
    b = make_section(year, grade, "B", class_teacher=min_)
    c = make_section(year, grade, "C")
    maths = make_subject(school, name_my="သင်္ချာ")
    english = make_subject(school, "English", "ENG")
    assign(a, maths, hnin)
    assign(b, maths, hnin)
    assign(a, english, min_)
    # Added in another order than their roll numbers.
    students = [make_student(school, f"DPS-{n}", name) for n, name in enumerate(("Aung", "Bo", "Chit"), start=1)]
    for student, roll in zip(students, (3, 1, 2), strict=True):
        enrol(student, a, roll_no=roll)
    in_b = make_student(school, "DPS-8", "Hla")
    in_c = make_student(school, "DPS-9", "Zaw")
    enrol(in_b, b)
    enrol(in_c, c)

    far_year = make_year(other_school)
    make_term(far_year, "Term 2", date(2026, 10, 1), date(2026, 12, 31))
    far_teacher = make_user("far@other.test", school=other_school, full_name="Daw Far")
    far_section = make_section(far_year, make_grade(other_school), "A", class_teacher=far_teacher)
    far_subject = make_subject(other_school)
    assign(far_section, far_subject, far_teacher)
    far_student = make_student(other_school, "ODS-1", "Far")
    enrol(far_student, far_section)

    return SimpleNamespace(
        school=school, year=year, term=term, grade=grade, a=a, b=b, c=c, maths=maths, english=english,
        hnin=hnin, min=min_, students=students, in_b=in_b, in_c=in_c,
        far=SimpleNamespace(
            school=other_school, teacher=far_teacher, section=far_section, subject=far_subject, student=far_student
        ),
    )  # fmt: skip


@pytest.fixture
def hnin(world):
    return Api(world.hnin)


@pytest.fixture
def min_(world):
    return Api(world.min)


@pytest.fixture
def far(world):
    return Api(world.far.teacher)


@pytest.fixture
def make_paper(world):
    def make(section=None, subject=None, day=date(2026, 11, 25), name="Mid-term", published=True, **values):
        section = section or world.a
        exam, _ = Exam.objects.get_or_create(
            school=world.school, term=world.term, name=name, defaults={"is_published": published}
        )
        return ExamPaper.objects.create(
            **{
                "school": world.school,
                "exam": exam,
                "section": section,
                "subject": subject or world.maths,
                "date": day,
                "starts": time(9),
                "ends": time(11),
                "max_mark": 50,
                "pass_mark": 20,
                **values,
            }
        )

    return make
