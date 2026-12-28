"""Home, profile, classes, student records, requests and files."""

from django.db.models import Q
from django.utils import timezone
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.assignments.models import Assignment, LearningResource, Submission
from apps.assignments.services import pending_grading, visible
from apps.attendance.models import AttendanceEntry
from apps.attendance.services import sessions, totals
from apps.examinations.models import MarkEntry, MarkSheet
from apps.examinations.services import OPEN, papers, students_for
from apps.students.models import Student

from . import requests as inbox
from .api import FacultyView
from .directory import (
    allocations,
    audit,
    class_json,
    my_sections,
    names,
    person,
    plain,
    require_student,
    roster,
    stamp,
    student_json,
    subject_json,
    term_on,
    years,
)
from .errors import ApiError
from .files import download, file_json, store
from .forms import Form
from .models import StudentRemark, TeacherFile

SATURDAY = 5


class DashboardView(FacultyView):
    """What waits for the teacher today."""

    def get(self, request):
        teacher = self.teacher
        weekday = teacher.today.weekday() < SATURDAY
        marks = [
            {
                "id": str(paper.pk),
                "class": class_json(paper.section),
                "subject": subject_json(paper.subject),
                "left": len(students_for(paper)) - (paper.sheet.entries.count() if hasattr(paper, "sheet") else 0),
            }
            for paper in papers(teacher).filter(date__lte=teacher.today)
            if not hasattr(paper, "sheet") or paper.sheet.status in OPEN
        ]
        leave = inbox.visible_requests(teacher, "leave").first()
        return Response(
            {
                "name": person(teacher.user),
                "now": stamp(timezone.now()),
                "has_term": term_on(teacher, teacher.today) is not None,
                # Any teacher of a class may take attendance, but only its class teacher is
                # reminded, and never at the weekend.
                "attendance": [
                    {"class": class_json(section), "submitted": submitted}
                    for section, submitted in sessions(teacher, teacher.today)
                    if weekday and section.class_teacher_id == teacher.user.pk
                ],
                "homework_to_check": pending_grading(teacher).count(),
                "marks_to_enter": marks,
                "leave": {"status": leave.status, **leave.payload} if leave else None,
            }
        )


class ProfileView(FacultyView):
    def get(self, request):
        user = self.teacher.user
        return Response(
            {"name": person(user), "school": user.school.name, "phone": user.phone, "email": user.email}
        )


class ClassesView(FacultyView):
    """A year's classes. Class lists of earlier years stay closed."""

    def get(self, request):
        teacher = self.teacher
        form = Form(request.query_params)
        year_id = form.id("year_id", required=False)
        form.check()
        all_years = list(years(teacher))
        year = next((row for row in all_years if (row.pk == year_id if year_id else row.is_current)), None)
        if year_id and year is None:
            raise ApiError("not_found", 404)
        subjects = {}
        for row in allocations(teacher, year) if year else []:
            subjects.setdefault(row.section_id, []).append(subject_json(row.subject))
        return Response(
            {
                "years": [{"id": str(row.pk), "name": names(row), "current": row.is_current} for row in all_years],
                "year_id": str(year.pk) if year else None,
                "classes": [
                    {
                        **class_json(section),
                        "class_teacher": section.class_teacher_id == teacher.user.pk,
                        "subjects": subjects.get(section.pk, []),
                        "students": [student_json(s) for s in roster(section)] if year.is_current else None,
                    }
                    for section in (my_sections(teacher, year) if year else [])
                ],
            }
        )


class RequestsView(FacultyView):
    returns_list = True

    def get(self, request):
        form = Form(request.query_params)
        kind = form.choice("kind", inbox.KINDS)
        form.check()
        return Response([inbox.request_json(row) for row in inbox.visible_requests(self.teacher, kind)])

    def post(self, request):
        return Response(inbox.request_json(inbox.create(self.teacher, request.data)), status=201)


# --- Student records ----------------------------------------------------------


class StudentsView(FacultyView):
    returns_list = True

    def get(self, request):
        return Response(
            [
                {**class_json(section), "students": [student_json(student) for student in roster(section)]}
                for section in my_sections(self.teacher)
            ]
        )


def remark_json(row):
    return {
        "id": str(row.pk),
        "text": row.text,
        "author": person(row.teacher),
        "created_at": stamp(row.created_at),
    }


class StudentView(FacultyView):
    """This year's record, also for the class a student moved from during the year."""

    queryset = Student.objects.all()

    def get(self, request, pk):
        teacher = self.teacher
        student, section = require_student(teacher, pk)
        year = section.academic_year_id
        # The teacher's own subjects once submitted; other subjects only after the office publishes.
        marks = (
            MarkEntry.objects.filter(student=student, sheet__paper__section__academic_year=year)
            .filter(Q(sheet__status=MarkSheet.PUBLISHED) | Q(sheet__paper__in=papers(teacher).values("pk")))
            .exclude(sheet__status__in=OPEN)
            .select_related("sheet__paper__exam", "sheet__paper__subject")
            .order_by("-sheet__paper__date")
        )
        work = (
            Submission.objects.filter(
                student=student,
                assignment__in=visible(Assignment, teacher).values("pk"),
                status=Submission.RETURNED,
            )
            .select_related("assignment__subject")
            .order_by("-returned_at")
        )
        attendance = AttendanceEntry.objects.filter(student=student, register__section__academic_year=year)
        remarks = StudentRemark.objects.filter(student=student, section__academic_year=year)
        referrals = inbox.visible_requests(teacher, "student_referral").filter(target_id=student.pk)
        return Response(
            {
                **student_json(student),
                "class": class_json(section),
                "attendance": totals(attendance.values_list("status", flat=True)),
                "marks": [
                    {
                        "id": str(row.pk),
                        "exam": names(row.sheet.paper.exam),
                        "subject": subject_json(row.sheet.paper.subject),
                        "mark": plain(row.mark),
                        "absent": row.absent,
                        "max_mark": plain(row.sheet.paper.max_mark),
                        "published": row.sheet.status == MarkSheet.PUBLISHED,
                    }
                    for row in marks
                ],
                "assignments": [
                    {
                        "id": str(row.pk),
                        "title": row.assignment.title,
                        "subject": subject_json(row.assignment.subject),
                        "points": plain(row.points),
                        "max_points": plain(row.assignment.max_points),
                    }
                    for row in work
                ],
                "remarks": [
                    remark_json(row) for row in remarks.select_related("teacher").order_by("-created_at")
                ],
                "referrals": [inbox.request_json(row) for row in referrals],
            }
        )


class RemarksView(FacultyView):
    queryset = Student.objects.all()

    def post(self, request, pk):
        teacher = self.teacher
        student, section = require_student(teacher, pk)
        form = Form(request.data)
        text = form.text("text", 2000)
        form.check()
        row = StudentRemark.objects.create(
            school=teacher.school, student=student, section=section, teacher=teacher.user, text=text
        )
        audit(teacher, "student_remark.created", row, section)
        return Response(remark_json(row), status=201)


# --- Private files ------------------------------------------------------------


class FilesView(FacultyView):
    parser_classes = [MultiPartParser]

    def post(self, request):
        return Response(file_json(store(self.teacher, request.data.get("file"))), status=201)


class FileView(FacultyView):
    """The owner's files, and files of homework and teaching material for the teacher's classes."""

    queryset = TeacherFile.objects.all()

    def get(self, request, pk):
        teacher = self.teacher
        row = self.get_queryset().get(pk=pk)
        homework = visible(Assignment, teacher)
        allowed = (
            row.owner_id == teacher.user.pk
            or homework.filter(attachment=row).exists()
            or visible(LearningResource, teacher).filter(file=row).exists()
            or Submission.objects.filter(file=row, assignment__in=homework.values("pk")).exists()
        )
        if not allowed:
            raise ApiError("not_found", 404)
        return download(row)
