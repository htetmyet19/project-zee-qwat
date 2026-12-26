from django.db.models import Q
from rest_framework.response import Response

from apps.integration.api import FacultyView
from apps.integration.directory import (
    audit,
    class_json,
    names,
    plain,
    student_json,
    subject_json,
    taught_filter,
)
from apps.integration.errors import ApiError
from apps.integration.files import file_json, own_file
from apps.integration.forms import Form
from apps.integration.models import ReviewRequest

from . import services
from .models import Exam, ExamDuty, ExamPaper, MarkSheet, QuestionPaper


def paper_json(paper):
    return {
        "id": paper.pk,
        "exam": names(paper.exam),
        "class": class_json(paper.class_section),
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
    def get(self, request):
        teacher = self.teacher
        duties = ExamDuty.objects.filter(staff=teacher.staff, school=teacher.school)
        allowed = teacher.policy.question_papers_enabled and teacher.staff.can_submit_question_papers
        rows = (
            ExamPaper.objects.filter(
                Q(taught_filter(teacher)) | Q(duties__in=duties),
                school=teacher.school,
                exam__is_published=True,
                exam__term=teacher.term,
            )
            .select_related("exam", "class_section", "subject")
            .distinct()
            .order_by("date", "starts")
        )
        roles = dict(duties.values_list("paper_id", "role"))
        taught = set(services.papers(teacher).values_list("pk", flat=True))
        sent = {
            item.paper_id: item
            for item in QuestionPaper.objects.filter(submitted_by=teacher.staff, paper__in=rows)
            .select_related("file")
            .order_by("submitted_at")
        }
        exams = {}
        for paper in rows:
            exam: Exam = paper.exam
            item = exams.setdefault(
                exam.pk,
                {
                    "id": exam.pk,
                    "name": names(exam),
                    "instructions": {
                        "en": exam.instructions_en,
                        "my": exam.instructions_my or exam.instructions_en,
                    },
                    "papers": [],
                },
            )
            item["papers"].append(
                {
                    **paper_json(paper),
                    "duty": roles.get(paper.pk),
                    "teaching": paper.pk in taught,
                    "can_submit_question_paper": allowed
                    and paper.pk in taught
                    and paper.date > teacher.today,
                    "question_paper": file_json(sent[paper.pk].file) if paper.pk in sent else None,
                }
            )
        return Response(
            {"today": teacher.today, "question_papers_enabled": allowed, "exams": list(exams.values())}
        )


class QuestionPaperView(FacultyView):
    queryset = ExamPaper.objects.all()

    def post(self, request, pk):
        teacher = self.teacher
        if not (teacher.policy.question_papers_enabled and teacher.staff.can_submit_question_papers):
            raise ApiError("question_papers_not_allowed", 403)
        paper = services.require_paper(teacher, pk)
        if paper.date <= teacher.today:
            raise ApiError("exam_already_held", 409)
        form = Form(request.data)
        file_id = form.id("file_id")
        form.check()
        row = QuestionPaper.objects.create(
            school=teacher.school, paper=paper, submitted_by=teacher.staff, file=own_file(teacher, file_id)
        )
        audit(teacher, "question_paper.submitted", row)
        return Response({"question_paper": file_json(row.file)}, status=201)


def progress_json(paper):
    sheet = getattr(paper, "sheet", None)
    return {
        "status": sheet.status if sheet else "not_started",
        "entered": sheet.entries.count() if sheet else 0,
        "students": len(services.students_for(paper)),
    }


class PapersView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        return Response(
            [
                {**paper_json(paper), **progress_json(paper), "open": paper.date <= teacher.today}
                for paper in services.papers(teacher)
            ]
        )


def marks_json(teacher, paper):
    sheet: MarkSheet | None = services.sheet_of(paper)
    entries = {entry.student_id: entry for entry in sheet.entries.select_related("student")} if sheet else {}
    locked = bool(sheet) and sheet.status not in services.OPEN
    if locked:
        students = sorted(
            (entry.student for entry in entries.values()), key=lambda item: (item.name_en, item.code)
        )
    else:
        students = services.students_for(paper)
    corrections = (
        ReviewRequest.objects.filter(
            kind="marks_correction", target_id=sheet.pk, school=teacher.school
        ).order_by("-created_at")
        if sheet
        else []
    )
    return {
        "paper": paper_json(paper),
        "open": paper.date <= teacher.today,
        "status": sheet.status if sheet else "not_started",
        "locked": locked,
        "version": sheet.version if sheet else 0,
        "review_note": sheet.review_note if sheet else "",
        "submitted_at": teacher.stamp(sheet.submitted_at) if sheet else None,
        "students": [
            {
                **student_json(student),
                **(
                    services.entry_json(entries[student.pk])
                    if student.pk in entries
                    else {"mark": None, "absent": False}
                ),
            }
            for student in students
        ],
        "corrections": [
            {
                "id": row.pk,
                "status": row.status,
                "reason": row.reason,
                "changes": row.payload["changes"],
                "decision_note": row.decision_note,
                "created_at": teacher.stamp(row.created_at),
            }
            for row in corrections
        ],
    }


class MarksView(FacultyView):
    queryset = ExamPaper.objects.all()
    submit = False

    def get(self, request, pk):
        teacher = self.teacher
        return Response(marks_json(teacher, services.require_paper(teacher, pk)))

    def save(self, request, pk):
        teacher = self.teacher
        data = Form(request.data).data
        services.save_marks(teacher, pk, data.get("version"), data.get("entries"), self.submit)
        return Response(marks_json(teacher, services.require_paper(teacher, pk)))

    def put(self, request, pk):
        return self.save(request, pk)


class SubmitMarksView(MarksView):
    submit = True
    http_method_names = ["post"]

    def post(self, request, pk):
        return self.save(request, pk)


class MarksCorrectionView(FacultyView):
    queryset = ExamPaper.objects.all()

    def post(self, request, pk):
        teacher = self.teacher
        form = Form(request.data)
        reason = form.text("reason", 1000)
        form.check()
        row = services.request_correction(teacher, pk, reason, request.data.get("changes"))
        return Response({"id": row.pk, "status": row.status}, status=201)
