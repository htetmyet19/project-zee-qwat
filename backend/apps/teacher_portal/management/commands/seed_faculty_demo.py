"""Attendance, homework, exams and requests for the demo teachers. Development only.

Run after ``seed_demo``, which makes the classes, subjects and students. It adds
only Faculty's own rows, once: a second run changes nothing. Dates follow the day
it runs. Writes no audit entries (it's seed data, not a teacher's action).
"""

from datetime import datetime, time, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.academics.selectors import current_term, sections_for_teacher, teacher_assignments, terms_for_year
from apps.accounts.models import Role, User
from apps.assignments.models import Assignment, LearningResource, Submission
from apps.attendance.models import AttendanceEntry, AttendanceRegister
from apps.examinations.models import Exam, ExamDuty, ExamPaper, MarkEntry, MarkSheet
from apps.students.selectors import students_in_section
from apps.teacher_portal.models import ReviewRequest, StudentRemark

TEACHERS = [f"teacher{number}@demo.zeeqwat.test" for number in range(1, 5)]
SCHOOL_DAYS = 10
STATUSES = ["present"] * 8 + ["late", "present", "absent", "present", "excused"]
GRADE_BANDS = [
    {"label": "A", "min_percent": 80},
    {"label": "B", "min_percent": 60},
    {"label": "C", "min_percent": 40},
    {"label": "D", "min_percent": 0},
]


class Command(BaseCommand):
    help = "Create sample Faculty records for the demo teachers (development only)."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_faculty_demo only runs with DEBUG=True.")
        self.teachers = list(User.objects.filter(email__in=TEACHERS, role=Role.FACULTY).order_by("email"))
        self.school = self.teachers[0].school if self.teachers else None
        if len(self.teachers) < len(TEACHERS) or not terms_for_year(self.school).exists():
            raise CommandError("Run `manage.py seed_demo` first.")
        if Exam.objects.filter(school=self.school).exists():
            self.stdout.write("The demo teachers already have records; nothing changed.")
            return
        self.today = timezone.localdate()
        with transaction.atomic():
            self.attendance()
            for teacher in self.teachers:
                self.homework(teacher)
            self.exams()
            self.requests(self.teachers[0])
        self.stdout.write(self.style.SUCCESS("Added attendance, homework, exams and requests for the demo teachers."))

    def at(self, days, hour=9):
        return timezone.make_aware(datetime.combine(self.today + timedelta(days=days), time(hour)))

    def attendance(self):
        """The last ten school days, taken by each class teacher. Today is left to do."""
        days = [self.today - timedelta(days=back) for back in range(1, 60)]
        days = [day for day in days if day.weekday() < 5 and current_term(self.school, day)][:SCHOOL_DAYS]
        entries = []
        for teacher in self.teachers:
            for section in sections_for_teacher(teacher).filter(class_teacher=teacher):
                for number, day in enumerate(days):
                    register, new = AttendanceRegister.objects.get_or_create(
                        section=section, date=day, defaults={"school": self.school, "submitted_by": teacher}
                    )
                    entries += [
                        AttendanceEntry(
                            school=self.school,
                            register=register,
                            student=student,
                            status=STATUSES[(student.pk * 3 + number) % len(STATUSES)],
                        )
                        for student in students_in_section(section, on_date=day)
                        if new
                    ]
        AttendanceEntry.objects.bulk_create(entries)

    def homework(self, teacher):
        lesson = self.class_with_students(teacher)
        about = {
            "school": self.school, "section": lesson.section, "subject": lesson.subject, "created_by": teacher,
        }  # fmt: skip
        given = Assignment.objects.create(
            **about,
            title="Exercise 4, questions 1 to 5",
            instructions="Write the answers in your exercise book.",
            due_at=self.at(2, 16),
            max_points=20,
            status=Assignment.PUBLISHED,
            published_at=self.at(-2),
        )
        Assignment.objects.create(
            **about,
            title="Revision for next week",
            instructions="Read chapter 5 and write three questions.",
            due_at=self.at(7, 16),
            max_points=10,
        )
        for number, student in enumerate(students_in_section(lesson.section)):
            returned = number > 0
            Submission.objects.create(
                school=self.school,
                assignment=given,
                student=student,
                text="My answers: 12, 7, 30, 4 and 9.",
                submitted_at=self.at(-1, 15),
                **(
                    {"status": "returned", "points": 17, "feedback": "Clear answers.", "returned_at": self.at(0, 7)}
                    if returned
                    else {}
                ),
            )
            StudentRemark.objects.create(
                school=self.school, student=student, section=lesson.section, teacher=teacher,
                text="Asks good questions and helps classmates.",
            )  # fmt: skip
        LearningResource.objects.create(
            **about, kind="note", title="How to study at home", status="published",
            body="Read for ten minutes. Close the book. Say what you remember.",
        )  # fmt: skip
        LearningResource.objects.create(
            **about, kind="link", title="More to read", status="published", url="https://simple.wikipedia.org/",
        )  # fmt: skip

    def class_with_students(self, teacher):
        """The teacher's lesson with the most students, so the lists are not empty."""
        lessons = list(teacher_assignments(teacher))
        return max(lessons, key=lambda row: students_in_section(row.section).count())

    def exams(self):
        """One exam a week ago and one in two weeks, for every teacher's own classes."""
        term = current_term(self.school) or terms_for_year(self.school).last()
        held = self.exam(term, "Monthly test", "လပတ်စာမေးပွဲ", -7)  # Burmese: native review pending
        self.exam(term, "Next monthly test", "နောက်လပတ်စာမေးပွဲ", 14)  # Burmese: native review pending
        for teacher in self.teachers:
            mine = {lesson.section_id for lesson in teacher_assignments(teacher)}
            first, second = held.papers.filter(section__in=mine, subject__in=self.subjects(teacher))[:2]
            self.sheet(first, teacher, MarkSheet.PUBLISHED, count=None)
            self.sheet(second, teacher, MarkSheet.DRAFT, count=1)

    def subjects(self, teacher):
        return {lesson.subject_id for lesson in teacher_assignments(teacher)}

    def exam(self, term, name, name_my, days):
        exam = Exam.objects.create(
            school=self.school, term=term, name=name, name_my=name_my, is_published=True,
            instructions="Be in the room ten minutes early.",
            instructions_my="စာမေးပွဲခန်းသို့ ဆယ်မိနစ် ကြိုရောက်ပါ။",  # Burmese: native review pending
        )  # fmt: skip
        for number, teacher in enumerate(self.teachers):
            colleague = self.teachers[(number + 1) % len(self.teachers)]
            own = sections_for_teacher(teacher).filter(class_teacher=teacher).values_list("pk", flat=True)
            for lesson in teacher_assignments(teacher).filter(section__in=list(own)):
                paper = ExamPaper.objects.create(
                    school=self.school, exam=exam, section=lesson.section, subject=lesson.subject,
                    date=self.today + timedelta(days=days), starts=time(9), ends=time(11),
                    room=lesson.section.room.removeprefix("Room "), max_mark=50, pass_mark=20,
                    grade_bands=GRADE_BANDS,
                )  # fmt: skip
                ExamDuty.objects.create(school=self.school, paper=paper, teacher=colleague, role="invigilator")
        return exam

    def sheet(self, paper, teacher, status, count):
        sheet = MarkSheet.objects.create(
            school=self.school, paper=paper, updated_by=teacher, status=status,
            submitted_at=self.at(-5) if status == MarkSheet.PUBLISHED else None,
        )  # fmt: skip
        MarkEntry.objects.bulk_create(
            MarkEntry(school=self.school, sheet=sheet, student=student, mark=31 + student.pk * 7 % 19)
            for student in students_in_section(paper.section, on_date=paper.date)[:count]
        )

    def requests(self, teacher):
        day = self.today + timedelta(days=20)
        ReviewRequest.objects.create(
            school=self.school, teacher=teacher, kind="leave", reason="My sister's wedding",
            payload={"leave_type": "casual", "starts_on": str(day), "ends_on": str(day)},
            status=ReviewRequest.APPROVED, decision_note="Approved.", decided_at=timezone.now(),
        )  # fmt: skip
        ReviewRequest.objects.create(
            school=self.school, teacher=teacher, kind="contact_correction", reason="I have a new number.",
            payload={"phone": "09 555 0199"},
        )  # fmt: skip
