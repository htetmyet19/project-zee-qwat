from rest_framework.response import Response

from apps.integration.api import FacultyView
from apps.integration.directory import (
    class_json,
    lesson_json,
    names,
    require_class,
    roster,
    student_json,
)
from apps.integration.forms import Form
from apps.integration.models import ReviewRequest

from . import services
from .models import AttendanceRegister


def session_json(section, slot, lesson, register):
    return {
        "class": class_json(section),
        "slot_id": slot.pk if slot else None,
        "lesson": lesson_json(lesson) if lesson else None,
        "submitted": register is not None,
    }


def register_json(teacher, register):
    if register is None:
        return None
    corrections = ReviewRequest.objects.filter(
        kind="attendance_correction", target_id=register.pk, school=teacher.school
    ).order_by("-created_at")
    return {
        "id": register.pk,
        "submitted_at": teacher.stamp(register.submitted_at),
        "submitted_by": names(register.submitted_by),
        "entries": {str(pk): status for pk, status in register.entries.values_list("student_id", "status")},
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


class OptionsView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        form = Form(request.query_params)
        date = form.date("date", required=False) or teacher.today
        form.check()
        services.check_date(teacher, date)
        return Response(
            {
                "mode": teacher.policy.attendance_mode,
                "date": date,
                "today": teacher.today,
                "term_starts": teacher.term.starts_on,
                "sessions": [
                    session_json(section, slot, lesson, services.find_register(section, date, slot))
                    for section, slot, lesson in services.sessions(teacher, date)
                ],
            }
        )


class RegisterView(FacultyView):
    def read_key(self, data):
        form = Form(data)
        key = form.id("class_id"), form.date("date"), form.id("slot_id", required=False)
        form.check()
        return key

    def respond(self, teacher, section, date, slot, lesson, status=200):
        register = services.find_register(section, date, slot)
        if register:  # show who was on the register then, not who is enrolled now
            entries = register.entries.select_related("student").order_by("student__name_en", "student__code")
            students = [entry.student for entry in entries]
        else:
            students = roster(section, date)
        return Response(
            {
                **session_json(section, slot, lesson, register),
                "date": date,
                "students": [student_json(student) for student in students],
                "register": register_json(teacher, register),
            },
            status=status,
        )

    def get(self, request):
        teacher = self.teacher
        class_id, date, slot_id = self.read_key(request.query_params)
        section, slot, lesson = services.require_session(teacher, class_id, date, slot_id)
        return self.respond(teacher, section, date, slot, lesson)

    def post(self, request):
        teacher = self.teacher
        class_id, date, slot_id = self.read_key(request.data)
        services.submit(teacher, class_id, date, slot_id, request.data.get("entries"))
        section, slot, lesson = services.require_session(teacher, class_id, date, slot_id)
        return self.respond(teacher, section, date, slot, lesson, status=201)


class CorrectionView(FacultyView):
    queryset = AttendanceRegister.objects.all()

    def post(self, request, pk):
        teacher = self.teacher
        form = Form(request.data)
        reason = form.text("reason", 1000)
        form.check()
        row = services.request_correction(teacher, pk, reason, request.data.get("changes"))
        return Response({"id": row.pk, "status": row.status}, status=201)


class SummaryView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        form = Form(request.query_params)
        class_id = form.id("class_id")
        form.check()
        section = require_class(teacher, class_id)
        counts = services.class_summary(section)
        return Response(
            {
                "class": class_json(section),
                "students": [
                    {**student_json(student), "totals": counts.get(student.pk) or services.totals([])}
                    for student in roster(section, teacher.today)
                ],
            }
        )
