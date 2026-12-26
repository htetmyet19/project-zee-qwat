"""Faculty screens that read Admin-owned data or send something to Admin."""

import datetime as dt

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.parsers import FileUploadParser
from rest_framework.response import Response

from apps.integration.errors import ApiError

from . import requests as inbox
from .api import FacultyView
from .directory import (
    allocations,
    audit,
    class_json,
    lesson_json,
    lessons,
    names,
    plain,
    require_class,
    require_student,
    roster,
    student_json,
    subject_json,
)
from .files import download, file_json, store
from .forms import Form
from .models import (
    Event,
    Guardian,
    LeaveBalance,
    Message,
    MessageThread,
    Notice,
    Notification,
    StaffAttendance,
    StoredFile,
    Student,
    StudentRemark,
    Term,
    TimetableSlot,
)

# --- 3.1 Account and profile -------------------------------------------------


class ContextView(FacultyView):
    """What the portal needs beyond the shared GET /api/auth/me/."""

    def get(self, request):
        teacher = self.teacher
        return Response(
            {
                "name": names(teacher.staff),
                "today": teacher.today,
                "attendance_mode": teacher.policy.attendance_mode,
                "unread": Notification.objects.filter(staff=teacher.staff, read_at__isnull=True).count(),
            }
        )


class ProfileView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        staff = teacher.staff
        return Response(
            {
                "name": names(staff),
                "staff_code": staff.staff_code,
                "status": staff.status,
                "joined_on": staff.joined_on,
                "school": teacher.school.name,
                "phone": staff.user.phone,
                "email": staff.user.email,
                "address": staff.address,
            }
        )


# --- 3.2 Classes and subjects ------------------------------------------------


class ClassesView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        form = Form(request.query_params)
        term_id = form.id("term_id", required=False)
        form.check()
        terms = list(Term.objects.filter(school=teacher.school).order_by("-starts_on"))
        term = next((row for row in terms if row.pk == term_id), None) if term_id else teacher.term
        if term_id and term is None:
            raise ApiError("not_found", 404)
        rows = list(allocations(teacher, term)) if term else []
        current = term is not None and teacher.term is not None and term.pk == teacher.term.pk
        # Old rosters stay closed unless the school's policy keeps them open.
        show_roster = current or teacher.policy.past_term_rosters
        on_date = teacher.today if current else (term.ends_on if term else teacher.today)
        weekly = list(
            TimetableSlot.objects.filter(
                staff=teacher.staff, class_section__in=[row.class_section_id for row in rows]
            )
        )
        classes = {}
        for row in rows:
            section = row.class_section
            item = classes.setdefault(
                section.pk,
                {
                    **class_json(section),
                    "subjects": [],
                    "students": [student_json(s) for s in roster(section, on_date)] if show_roster else None,
                },
            )
            periods = sum(
                1 for s in weekly if (s.class_section_id, s.subject_id) == (section.pk, row.subject_id)
            )
            item["subjects"].append({**subject_json(row.subject), "weekly_periods": periods})
        return Response(
            {
                "terms": [
                    {"id": row.pk, "name": names(row), "current": row == teacher.term} for row in terms
                ],
                "term_id": term.pk if term else None,
                "classes": list(classes.values()),
                "weekly_periods": len(weekly),
            }
        )


# --- 3.3 Timetable -----------------------------------------------------------


class TimetableView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        form = Form(request.query_params)
        start = form.date("start", required=False) or teacher.today
        end = form.date("end", required=False) or start
        form.check()
        if not 0 <= (end - start).days <= 31:
            raise ApiError("invalid_request")
        return Response(
            {
                "today": teacher.today,
                "start": start,
                "end": end,
                "lessons": [lesson_json(lesson) for lesson in lessons(teacher, start, end)],
            }
        )


class RequestsView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        form = Form(request.query_params)
        kind = form.choice("kind", inbox.KINDS)
        form.check()
        return Response([inbox.request_json(teacher, row) for row in inbox.visible_requests(teacher, kind)])

    def post(self, request):
        teacher = self.teacher
        return Response(inbox.request_json(teacher, inbox.create(teacher, request.data)), status=201)


# --- 3.9 Student progress ----------------------------------------------------


class StudentsView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        sections = {row.class_section_id: row.class_section for row in allocations(teacher)}
        return Response(
            [
                {**class_json(section), "students": [student_json(s) for s in roster(section, teacher.today)]}
                for section in sections.values()
            ]
        )


def remark_json(teacher, row):
    return {
        "id": row.pk,
        "text": row.text,
        "author": names(row.staff),
        "mine": row.staff_id == teacher.staff.pk,
        "created_at": teacher.stamp(row.created_at),
    }


class StudentView(FacultyView):
    queryset = Student.objects.all()

    def get(self, request, pk):
        from apps.assignments.models import Submission
        from apps.attendance.models import AttendanceEntry
        from apps.attendance.services import totals
        from apps.examinations.models import MarkEntry, MarkSheet

        teacher = self.teacher
        student, section = require_student(teacher, pk)
        subjects = {row.subject_id for row in allocations(teacher) if row.class_section_id == section.pk}
        # My own subjects once submitted; other subjects only after Admin publishes.
        marks = (
            MarkEntry.objects.filter(student=student, sheet__paper__class_section=section)
            .filter(Q(sheet__status=MarkSheet.PUBLISHED) | Q(sheet__paper__subject__in=subjects))
            .exclude(sheet__status__in=(MarkSheet.DRAFT, MarkSheet.RETURNED))
            .select_related("sheet__paper__exam", "sheet__paper__subject")
            .order_by("-sheet__paper__date")
        )
        work = (
            Submission.objects.filter(
                student=student,
                assignment__class_section=section,
                assignment__subject__in=subjects,
                status=Submission.RETURNED,
            )
            .select_related("assignment__subject")
            .order_by("-returned_at")
        )
        attendance = AttendanceEntry.objects.filter(student=student, register__class_section=section)
        remarks = StudentRemark.objects.filter(student=student, class_section=section).select_related("staff")
        referrals = inbox.visible_requests(teacher, "student_referral").filter(target_id=student.pk)
        return Response(
            {
                **student_json(student),
                "class": class_json(section),
                "attendance": totals(attendance.values_list("status", flat=True)),
                "marks": [
                    {
                        "id": row.pk,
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
                        "id": row.pk,
                        "title": row.assignment.title,
                        "subject": subject_json(row.assignment.subject),
                        "points": plain(row.points),
                        "max_points": plain(row.assignment.max_points),
                    }
                    for row in work
                ],
                "remarks": [remark_json(teacher, row) for row in remarks.order_by("-created_at")],
                "referrals": [inbox.request_json(teacher, row) for row in referrals],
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
            school=teacher.school, student=student, class_section=section, staff=teacher.staff, text=text
        )
        audit(teacher, "remark.created", row)
        return Response(remark_json(teacher, row), status=201)


# --- 3.10 Announcements and events -------------------------------------------


def my_class_ids(teacher):
    return allocations(teacher).values("class_section")


def visible_notices(teacher):
    return (
        Notice.objects.filter(school=teacher.school, status=Notice.PUBLISHED)
        .filter(Q(class_section__isnull=True) | Q(class_section__in=my_class_ids(teacher)))
        .select_related("class_section", "author")
        .order_by("-published_at")
    )


def notice_json(teacher, row):
    return {
        "id": row.pk,
        "title": {"en": row.title, "my": row.title_my or row.title},
        "body": {"en": row.body, "my": row.body_my or row.body},
        "class": class_json(row.class_section) if row.class_section else None,
        "author": names(row.author) if row.author else None,
        "status": row.status,
        "decision_note": row.decision_note,
        "date": teacher.stamp(row.published_at or row.created_at),
    }


def save_notice(teacher, data, row=None):
    if not teacher.staff.can_draft_notices:
        raise ApiError("notices_not_allowed", 403)
    form = Form(data)
    class_id, title, body = form.id("class_id"), form.text("title", 160), form.text("body", 4000)
    form.check()
    row = row or Notice(school=teacher.school, author=teacher.staff)
    row.class_section, row.title, row.body = require_class(teacher, class_id), title, body
    row.status = Notice.DRAFT
    row.save()
    return row


def own_notice(teacher, pk):
    row = (
        Notice.objects.select_for_update()
        .filter(pk=pk, school=teacher.school, author=teacher.staff, class_section__in=my_class_ids(teacher))
        .first()
    )
    if row is None:
        raise ApiError("not_found", 404)
    if row.status not in (Notice.DRAFT, Notice.REJECTED):
        raise ApiError("already_submitted", 409)
    return row


class NoticesView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        mine = (
            Notice.objects.filter(author=teacher.staff, class_section__in=my_class_ids(teacher))
            .select_related("class_section", "author")
            .order_by("-created_at")
        )
        return Response(
            {
                "can_draft": teacher.staff.can_draft_notices,
                "needs_approval": teacher.policy.notices_need_approval,
                "published": [notice_json(teacher, row) for row in visible_notices(teacher)],
                "mine": [notice_json(teacher, row) for row in mine],
            }
        )

    def post(self, request):
        teacher = self.teacher
        return Response(notice_json(teacher, save_notice(teacher, request.data)), status=201)


class NoticeView(FacultyView):
    queryset = Notice.objects.all()

    @transaction.atomic
    def put(self, request, pk):
        teacher = self.teacher
        return Response(notice_json(teacher, save_notice(teacher, request.data, own_notice(teacher, pk))))


class SubmitNoticeView(FacultyView):
    queryset = Notice.objects.all()

    @transaction.atomic
    def post(self, request, pk):
        teacher = self.teacher
        if not teacher.staff.can_draft_notices:
            raise ApiError("notices_not_allowed", 403)
        row = own_notice(teacher, pk)
        if teacher.policy.notices_need_approval:
            row.status = Notice.PENDING
        else:
            row.status, row.published_at = Notice.PUBLISHED, timezone.now()
        row.save()
        audit(teacher, f"notice.{row.status}", row)
        return Response(notice_json(teacher, row))


class EventsView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        rows = (
            Event.objects.filter(school=teacher.school, ends_on__gte=teacher.today)
            .prefetch_related("duties")
            .order_by("starts_on")
        )
        return Response(
            [
                {
                    "id": row.pk,
                    "title": {"en": row.title, "my": row.title_my or row.title},
                    "place": {"en": row.place, "my": row.place_my or row.place},
                    "starts_on": row.starts_on,
                    "ends_on": row.ends_on,
                    "duties": [
                        {"en": duty.duty, "my": duty.duty_my or duty.duty}
                        for duty in row.duties.all()
                        if duty.staff_id == teacher.staff.pk
                    ],
                }
                for row in rows
            ]
        )


class NotificationsView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        return Response(
            [
                {
                    "id": row.pk,
                    "code": row.code,
                    "params": row.params,
                    "link": row.link,
                    "read": row.read_at is not None,
                    "created_at": teacher.stamp(row.created_at),
                }
                for row in Notification.objects.filter(staff=teacher.staff).order_by("-created_at")[:100]
            ]
        )

    def post(self, request):
        """Mark everything read."""
        teacher = self.teacher
        Notification.objects.filter(staff=teacher.staff, read_at__isnull=True).update(read_at=timezone.now())
        return Response(status=204)


# --- 3.11 Staff attendance and leave -----------------------------------------


class LeaveView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        days = StaffAttendance.objects.filter(
            staff=teacher.staff, date__gte=teacher.today - dt.timedelta(days=30), date__lte=teacher.today
        ).order_by("-date")
        balances = None
        if teacher.policy.leave_balance_enabled:
            balances = [
                {"leave_type": row.leave_type, "allowed": row.days_allowed, "used": row.days_used}
                for row in LeaveBalance.objects.filter(staff=teacher.staff).order_by("leave_type")
            ]
        items = []
        for row in inbox.visible_requests(teacher, "leave"):
            item = inbox.request_json(teacher, row)
            if row.status == "approved":  # the resulting schedule change, straight from the timetable
                span = [dt.date.fromisoformat(row.payload[key]) for key in ("starts_on", "ends_on")]
                item["lessons"] = [lesson_json(lesson) for lesson in lessons(teacher, *span)]
            items.append(item)
        return Response(
            {
                "attendance": [
                    {
                        "date": row.date,
                        "status": row.status,
                        "checked_in": row.checked_in.strftime("%H:%M") if row.checked_in else None,
                    }
                    for row in days
                ],
                "balances": balances,
                "requests": items,
            }
        )


# --- 3.12 Communication and support ------------------------------------------


def my_students(teacher):
    found = {}
    for allocation in allocations(teacher):
        section = allocation.class_section
        for student in roster(section, teacher.today):
            found[student.pk] = (student, section)
    return found


def message_status(teacher, channel):
    """Messages to families wait for review when the school's policy says so."""
    families = channel in (MessageThread.GUARDIAN, MessageThread.STUDENT)
    return Message.PENDING if families and teacher.policy.messages_need_review else Message.SENT


def guardian_json(row):
    return {"id": row.pk, "name": names(row), "relation": row.relation}


def thread_json(teacher, row):
    return {
        "id": row.pk,
        "channel": row.channel,
        "subject": row.subject,
        "student": student_json(row.student) if row.student else None,
        "guardian": guardian_json(row.guardian) if row.guardian else None,
        "messages": [
            {
                "id": message.pk,
                "sender": message.sender,
                "body": message.body,
                "status": message.status,
                "created_at": teacher.stamp(message.created_at),
            }
            for message in sorted(row.messages.all(), key=lambda message: message.created_at)
        ],
    }


def visible_threads(teacher):
    return (
        MessageThread.objects.filter(school=teacher.school, staff=teacher.staff)
        .filter(Q(student__isnull=True) | Q(student__in=list(my_students(teacher))))
        .select_related("student", "guardian")
        .prefetch_related("messages")
        .order_by("-updated_at")
    )


class RecipientsView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        students = my_students(teacher)
        guardians = {}
        for row in Guardian.objects.filter(
            school=teacher.school, student__in=list(students), contact_allowed=True
        ):
            guardians.setdefault(row.student_id, []).append(guardian_json(row))
        return Response(
            {
                "needs_review": teacher.policy.messages_need_review,
                "students": [
                    {
                        **student_json(student),
                        "class": class_json(section),
                        "guardians": guardians.get(pk, []),
                    }
                    for pk, (student, section) in students.items()
                ],
            }
        )


class MessagesView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        return Response([thread_json(teacher, row) for row in visible_threads(teacher)])

    @transaction.atomic
    def post(self, request):
        teacher = self.teacher
        form = Form(request.data)
        channel = form.choice("channel", ("guardian", "student", "admin"))
        subject, body = form.text("subject", 160), form.text("body", 4000)
        student_id = form.id("student_id") if channel in ("guardian", "student") else None
        guardian_id = form.id("guardian_id") if channel == "guardian" else None
        form.check()
        student = require_student(teacher, student_id)[0] if student_id else None
        guardian = None
        if guardian_id:
            guardian = Guardian.objects.filter(
                pk=guardian_id, student=student, school=teacher.school, contact_allowed=True
            ).first()
            if guardian is None:
                raise ApiError("recipient_not_allowed", 404)
        thread = MessageThread.objects.create(
            school=teacher.school,
            staff=teacher.staff,
            channel=channel,
            student=student,
            guardian=guardian,
            subject=subject,
        )
        Message.objects.create(
            school=teacher.school,
            thread=thread,
            sender="teacher",
            body=body,
            status=message_status(teacher, channel),
        )
        audit(teacher, "message.created", thread)
        return Response(thread_json(teacher, visible_threads(teacher).get(pk=thread.pk)), status=201)


class RepliesView(FacultyView):
    queryset = MessageThread.objects.all()

    @transaction.atomic
    def post(self, request, pk):
        teacher = self.teacher
        thread = visible_threads(teacher).filter(pk=pk).first()
        if thread is None:
            raise ApiError("not_found", 404)
        if thread.guardian and not thread.guardian.contact_allowed:
            raise ApiError("recipient_not_allowed", 404)
        form = Form(request.data)
        body = form.text("body", 4000)
        form.check()
        Message.objects.create(
            school=teacher.school,
            thread=thread,
            sender="teacher",
            body=body,
            status=message_status(teacher, thread.channel),
        )
        thread.save()  # moves the thread to the top
        audit(teacher, "message.created", thread)
        return Response(thread_json(teacher, visible_threads(teacher).get(pk=pk)), status=201)


# --- Private files -----------------------------------------------------------


class FilesView(FacultyView):
    parser_classes = [FileUploadParser]

    def post(self, request):
        return Response(file_json(store(self.teacher, request.data.get("file"))), status=201)


class FileView(FacultyView):
    queryset = StoredFile.objects.all()

    def get(self, request, pk):
        from apps.assignments.models import Assignment, LearningResource, Submission
        from apps.assignments.services import visible

        teacher = self.teacher
        row = StoredFile.objects.filter(pk=pk, school=teacher.school).first()
        allowed = row is not None and (
            row.owner_id == teacher.staff.pk
            or visible(Assignment, teacher).filter(attachment=row).exists()
            or visible(LearningResource, teacher).filter(file=row).exists()
            or Submission.objects.filter(file=row, assignment__in=visible(Assignment, teacher)).exists()
        )
        if not allowed:
            raise ApiError("not_found", 404)
        return download(row)
