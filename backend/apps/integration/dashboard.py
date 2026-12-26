import datetime as dt

from rest_framework.response import Response

from apps.assignments.services import pending_grading
from apps.attendance import services as attendance
from apps.examinations.services import OPEN, papers

from .api import FacultyView
from .directory import class_json, lesson_json, lessons, plain, subject_json
from .models import ReviewRequest
from .views import notice_json, visible_notices


def attendance_state(teacher, lesson):
    if not lesson.mine:
        return None
    slot = lesson.slot if attendance.takes_by_period(teacher) else None
    return "submitted" if attendance.find_register(lesson.slot.class_section, lesson.date, slot) else "open"


def pick_focus(teacher, today_lessons, coming):
    """Current class, else the next one today, else one missing attendance, else the next day's first."""
    clock = teacher.local_now.time()
    mine = [item for item in today_lessons if item["role"] != "covered"]
    for item in mine:
        if item["ends"] > clock.strftime("%H:%M"):
            return {**item, "when": "now" if item["starts"] <= clock.strftime("%H:%M") else "next"}
    for item in mine:
        if item["attendance"] == "open":
            return {**item, "when": "unfinished"}
    upcoming = next((lesson for lesson in coming if lesson.mine), None)
    return {**lesson_json(upcoming), "attendance": None, "when": "later"} if upcoming else None


class DashboardView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        today = [
            {**lesson_json(lesson), "attendance": attendance_state(teacher, lesson)}
            for lesson in lessons(teacher, teacher.today, teacher.today)
        ]
        day = dt.timedelta(days=1)
        coming = lessons(teacher, teacher.today + day, teacher.today + 7 * day)
        clock = teacher.local_now.strftime("%H:%M")
        registers = (
            [
                attendance.find_register(section, teacher.today, slot) is not None
                for section, slot, _ in attendance.sessions(teacher, teacher.today)
            ]
            if teacher.term
            else []
        )
        marks = []
        for paper in papers(teacher).filter(date__lte=teacher.today):
            sheet = getattr(paper, "sheet", None)
            if sheet is None or sheet.status in OPEN:
                students = len(attendance.roster(paper.class_section, paper.date))
                marks.append(
                    {
                        "id": paper.pk,
                        "class": class_json(paper.class_section),
                        "subject": subject_json(paper.subject),
                        "left": students - (sheet.entries.count() if sheet else 0),
                        "max_mark": plain(paper.max_mark),
                    }
                )
        leave = (
            ReviewRequest.objects.filter(staff=teacher.staff, kind="leave").order_by("-created_at").first()
        )
        return Response(
            {
                "now": teacher.stamp(teacher.now),
                "has_term": teacher.term is not None,
                "lessons": today,
                "focus": pick_focus(teacher, today, coming),
                "counts": {
                    "registers_total": len(registers),
                    "registers_done": sum(registers),
                    "pending_grading": pending_grading(teacher).count(),
                    "upcoming_classes": sum(
                        1 for item in today if item["role"] != "covered" and item["starts"] > clock
                    ),
                },
                "marks_to_enter": marks,
                "leave": {"status": leave.status, **leave.payload} if leave else None,
                "notices": [notice_json(teacher, row) for row in visible_notices(teacher)[:3]],
            }
        )
