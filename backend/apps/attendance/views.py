from rest_framework.response import Response

from apps.teacher_portal.api import FacultyView
from apps.teacher_portal.directory import (
    class_json,
    in_roll_order,
    person,
    require_class,
    roster,
    stamp,
    student_json,
    year_terms,
)
from apps.teacher_portal.errors import ApiError
from apps.teacher_portal.forms import Form
from apps.teacher_portal.models import ReviewRequest
from apps.teacher_portal.requests import correction_json

from . import services
from .models import AttendanceRegister


def register_json(register):
    corrections = ReviewRequest.objects.filter(
        kind="attendance_correction", target_id=register.pk, school=register.school_id
    ).order_by("-created_at")
    return {
        "id": str(register.pk),
        "submitted_at": stamp(register.submitted_at),
        "submitted_by": person(register.submitted_by),
        "entries": {str(pk): status for pk, status in register.entries.values_list("student_id", "status")},
        "corrections": [correction_json(row) for row in corrections],
    }


class OptionsView(FacultyView):
    """The classes a teacher may mark on a date."""

    def get(self, request):
        teacher = self.teacher
        form = Form(request.query_params)
        date = form.date("date", required=False) or teacher.today
        form.check()
        if date > teacher.today:
            raise ApiError("attendance_future_date")
        first_term = year_terms(teacher).first()
        return Response(
            {
                "date": date,
                "today": teacher.today,
                "first_day": first_term.start_date if first_term else teacher.today,
                "sessions": [
                    {"class": class_json(section), "submitted": submitted}
                    for section, submitted in services.sessions(teacher, date)
                ],
            }
        )


class RegisterView(FacultyView):
    def read_key(self, data):
        form = Form(data)
        key = form.id("class_id"), form.date("date")
        form.check()
        return key

    def respond(self, section, date, status=200):
        register = services.find_register(section, date)
        if register:  # show who was on the register then, not who is enrolled now
            entries = register.entries.select_related("student")
            students = in_roll_order([entry.student for entry in entries], section, date)
        else:
            students = roster(section, date)
        return Response(
            {
                "class": class_json(section),
                "date": date,
                "students": [student_json(student) for student in students],
                "register": register_json(register) if register else None,
            },
            status=status,
        )

    def get(self, request):
        section_id, date = self.read_key(request.query_params)
        section = require_class(self.teacher, section_id)
        services.check_date(self.teacher, date)
        return self.respond(section, date)

    def post(self, request):
        section_id, date = self.read_key(request.data)
        section = services.submit(self.teacher, section_id, date, request.data.get("entries"))
        return self.respond(section, date, status=201)


class CorrectionView(FacultyView):
    queryset = AttendanceRegister.objects.all()

    def post(self, request, pk):
        form = Form(request.data)
        reason = form.text("reason", 1000)
        form.check()
        row = services.request_correction(self.teacher, pk, reason, request.data.get("changes"))
        return Response({"id": str(row.pk), "status": row.status}, status=201)


class SummaryView(FacultyView):
    def get(self, request):
        form = Form(request.query_params)
        section_id = form.id("class_id")
        form.check()
        section = require_class(self.teacher, section_id)
        counts = services.class_summary(section)
        return Response(
            {
                "students": [
                    {**student_json(student), "totals": counts.get(student.pk) or services.totals([])}
                    for student in roster(section)
                ],
            }
        )
