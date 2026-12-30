from django.db.models import Count
from rest_framework.response import Response

from apps.teacher_portal.api import FacultyView
from apps.teacher_portal.directory import (
    audit,
    class_json,
    in_roll_order,
    names,
    plain,
    student_json,
    subject_json,
)
from apps.teacher_portal.errors import ApiError
from apps.teacher_portal.files import file_json, own_file
from apps.teacher_portal.forms import Form
from apps.teacher_portal.models import ReviewRequest
from apps.teacher_portal.requests import correction_json

from . import services
from .models import ExamPaper, QuestionPaper


def paper_json(paper):
    return {
        "id": str(paper.pk),
        "exam": names(paper.exam),
        "class": class_json(paper.section),
        "subject": subject_json(paper.subject),
        "date": paper.date,
        "starts": paper.starts.strftime("%H:%M"),
        "ends": paper.ends.strftime("%H:%M"),
        "room": paper.room,
        "max_mark": plain(paper.max_mark),
        "pass_mark": plain(paper.pass_mark),
        "decimal_places": paper.decimal_places,
        "grade_bands": paper.grade_bands,
    }


class ExamsView(FacultyView):
    """This year's exams, with the papers the teacher teaches or watches."""

    def get(self, request):
        teacher = self.teacher
        rows = list(services.relevant_papers(teacher))
        roles = dict(services.duties(teacher).values_list("paper_id", "role"))
        taught = set(services.papers(teacher).values_list("pk", flat=True))
        sent = {
            item.paper_id: item  # the newest one wins
            for item in QuestionPaper.objects.filter(submitted_by=teacher.user, paper__in=rows)
            .select_related("file")
            .order_by("submitted_at")
        }
        exams = {}
        for paper in rows:
            exam = exams.setdefault(
                paper.exam_id,
                {
                    "id": str(paper.exam_id),
                    "name": names(paper.exam),
                    "instructions": {
                        "en": paper.exam.instructions,
                        "my": paper.exam.instructions_my or paper.exam.instructions,
                    },
                    "papers": [],
                },
            )
            exam["papers"].append(
                {
                    **paper_json(paper),
                    "duty": roles.get(paper.pk),
                    "can_submit_question_paper": paper.pk in taught and paper.date > teacher.today,
                    "question_paper": file_json(sent[paper.pk].file) if paper.pk in sent else None,
                }
            )
        return Response({"today": teacher.today, "exams": list(exams.values())})


class QuestionPaperView(FacultyView):
    queryset = ExamPaper.objects.all()

    def post(self, request, pk):
        teacher = self.teacher
        paper = services.require_paper(teacher, pk)
        if paper.date <= teacher.today:
            raise ApiError("exam_already_held", 409)
        form = Form(request.data)
        file_id = form.id("file_id")
        form.check()
        row = QuestionPaper.objects.create(
            school=teacher.school, paper=paper, submitted_by=teacher.user, file=own_file(teacher, file_id)
        )
        audit(teacher, "question_paper.submitted", row, paper.section, paper.subject)
        return Response({"question_paper": file_json(row.file)}, status=201)


class PapersView(FacultyView):
    """Every paper this teacher marks, with how far the marking is."""

    returns_list = True

    def get(self, request):
        teacher = self.teacher
        return Response(
            [
                {
                    **paper_json(paper),
                    "status": paper.sheet.status if hasattr(paper, "sheet") else "not_started",
                    "entered": paper.entered,
                    "students": len(services.students_for(paper)),
                    "open": paper.date <= teacher.today,
                }
                for paper in services.papers(teacher).annotate(entered=Count("sheet__entries"))
            ]
        )


def marks_json(teacher, paper):
    sheet = getattr(paper, "sheet", None)
    entries = {entry.student_id: entry for entry in sheet.entries.select_related("student")} if sheet else {}
    locked = sheet is not None and sheet.status not in services.OPEN
    if locked:  # show who was marked, not who is enrolled now
        students = in_roll_order([entry.student for entry in entries.values()], paper.section, paper.date)
    else:
        students = services.students_for(paper)
    corrections = (
        ReviewRequest.objects.filter(
            kind="marks_correction", target_id=sheet.pk, school=teacher.school
        ).order_by("-created_at")
        if sheet
        else []
    )
    blank = {"mark": None, "absent": False}
    return {
        "paper": paper_json(paper),
        "open": paper.date <= teacher.today,
        "status": sheet.status if sheet else "not_started",
        "locked": locked,
        "version": sheet.version if sheet else 0,
        "review_note": sheet.review_note if sheet else "",
        "students": [
            {
                **student_json(student),
                **(services.entry_json(entries[student.pk]) if student.pk in entries else blank),
            }
            for student in students
        ],
        "corrections": [correction_json(row) for row in corrections],
    }


class MarksView(FacultyView):
    queryset = ExamPaper.objects.all()

    def get(self, request, pk):
        return Response(marks_json(self.teacher, services.require_paper(self.teacher, pk)))

    def put(self, request, pk):
        return self.save(request, pk, submit=False)

    def save(self, request, pk, submit):
        data = Form(request.data).data
        services.save_marks(self.teacher, pk, data.get("version"), data.get("entries"), submit)
        return Response(marks_json(self.teacher, services.require_paper(self.teacher, pk)))


class SubmitMarksView(MarksView):
    http_method_names = ["post"]

    def post(self, request, pk):
        return self.save(request, pk, submit=True)


class MarksCorrectionView(FacultyView):
    queryset = ExamPaper.objects.all()

    def post(self, request, pk):
        form = Form(request.data)
        reason = form.text("reason", 1000)
        form.check()
        row = services.request_correction(self.teacher, pk, reason, request.data.get("changes"))
        return Response({"id": str(row.pk), "status": row.status}, status=201)
