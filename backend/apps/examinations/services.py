from django.db import IntegrityError, transaction
from django.db.models import Exists, F, OuterRef
from django.utils import timezone

from apps.accounts.models import Role
from apps.audit.services import record_audit
from apps.teacher_portal.directory import audit, is_taught_by, plain, roster, year_terms
from apps.teacher_portal.errors import ApiError
from apps.teacher_portal.forms import parse_id, parse_number
from apps.teacher_portal.models import ReviewRequest

from .models import ExamDuty, ExamPaper, MarkEntry, MarkSheet

OPEN = (MarkSheet.DRAFT, MarkSheet.RETURNED)


def published_papers(teacher):
    """Papers of this year's published exams in the school."""
    return ExamPaper.objects.filter(
        school=teacher.school, exam__is_published=True, exam__term__in=year_terms(teacher).values("pk")
    ).select_related("exam", "section__grade", "subject", "sheet")


def papers(teacher):
    """Papers for the classes and subjects this teacher teaches: the only ones they may mark."""
    return published_papers(teacher).filter(is_taught_by(teacher)).order_by("-date", "section", "subject__name")


def duties(teacher):
    return ExamDuty.objects.filter(teacher=teacher.user, school=teacher.school)


def relevant_papers(teacher):
    """Papers this teacher teaches or watches."""
    on_duty = Exists(duties(teacher).filter(paper=OuterRef("pk")))
    return published_papers(teacher).filter(is_taught_by(teacher) | on_duty).order_by("date", "starts", "section")


def require_paper(teacher, paper_id):
    paper = papers(teacher).filter(pk=paper_id).first()
    if paper is None:
        raise ApiError("paper_not_assigned", 404)
    return paper


def students_for(paper):
    return roster(paper.section, paper.date)


def entry_json(entry):
    return {"mark": plain(entry.mark), "absent": entry.absent}


def read_marks(paper, raw, student_ids, require_all):
    """{student ID: (mark, absent)} for filled rows. Reports every bad row at once; writes nothing."""
    if not isinstance(raw, list) or len(raw) > 500:
        raise ApiError("invalid_request")
    marks, errors, seen = {}, {}, set()
    for item in raw:
        pk = parse_id(item.get("student_id")) if isinstance(item, dict) else None
        if pk is None or pk in seen or pk not in student_ids:
            raise ApiError("roster_mismatch")
        seen.add(pk)
        value, absent = item.get("mark"), item.get("absent") is True
        blank = value is None or (isinstance(value, str) and not value.strip())
        if absent:
            if blank:
                marks[pk] = (None, True)
            else:
                errors[str(pk)] = "absent_with_mark"
        elif not blank:
            number = parse_number(value, paper.decimal_places)
            if number is None:
                errors[str(pk)] = "invalid_number"
            elif number > paper.max_mark:
                errors[str(pk)] = "above_maximum"
            else:
                marks[pk] = (number, False)
    if require_all:
        for pk in student_ids - marks.keys():
            errors.setdefault(str(pk), "required")
    if errors:
        raise ApiError("marks_invalid", fields=errors, params={"max": plain(paper.max_mark)})
    return marks


@transaction.atomic
def save_marks(teacher, paper_id, version, raw, submit):
    paper = require_paper(teacher, paper_id)
    if paper.date > teacher.today:
        raise ApiError("exam_not_held_yet", 409)
    sheet = MarkSheet.objects.select_for_update().filter(paper=paper).first()
    if sheet and sheet.status not in OPEN:
        raise ApiError("marks_locked", 409)
    if version != (sheet.version if sheet else 0):
        raise ApiError("marks_changed", 409)
    student_ids = {student.pk for student in students_for(paper)}
    if submit and not student_ids:
        raise ApiError("roster_empty")
    marks = read_marks(paper, raw, student_ids, require_all=submit)
    if sheet is None:
        try:
            with transaction.atomic():
                sheet = MarkSheet.objects.create(school=teacher.school, paper=paper, updated_by=teacher.user)
        except IntegrityError as error:
            raise ApiError("marks_changed", 409) from error
    else:
        sheet.version += 1
    sheet.updated_by = teacher.user
    if submit:
        sheet.status, sheet.submitted_at = MarkSheet.SUBMITTED, timezone.now()
        audit(teacher, "marks.submitted", sheet, paper.section, paper.subject)
    sheet.save()
    sheet.entries.all().delete()
    MarkEntry.objects.bulk_create(
        MarkEntry(school=teacher.school, sheet=sheet, student_id=pk, mark=mark, absent=absent)
        for pk, (mark, absent) in marks.items()
    )
    return sheet


@transaction.atomic
def request_correction(teacher, paper_id, reason, raw_changes):
    """The marks stay as they are until the school office approves."""
    paper = require_paper(teacher, paper_id)
    sheet = MarkSheet.objects.select_for_update().filter(paper=paper).first()
    if sheet is None or sheet.status in OPEN:
        raise ApiError("marks_not_submitted", 409)
    current = {entry.student_id: entry for entry in sheet.entries.all()}
    wanted = read_marks(paper, raw_changes, current.keys(), require_all=False)
    changes = [
        {
            "student_id": str(pk),
            "from": entry_json(current[pk]),
            "to": {"mark": plain(mark), "absent": absent},
        }
        for pk, (mark, absent) in wanted.items()
        if (mark, absent) != (current[pk].mark, current[pk].absent)
    ]
    if not changes:
        raise ApiError("no_changes")
    about = {"kind": "marks_correction", "target_id": sheet.pk}
    if ReviewRequest.objects.filter(**about, status=ReviewRequest.PENDING).exists():
        raise ApiError("correction_pending", 409)
    row = ReviewRequest.objects.create(
        school=teacher.school, teacher=teacher.user, reason=reason, payload={"changes": changes}, **about
    )
    audit(teacher, "teacher_request.created", row, paper.section, paper.subject)
    return row


# --- The school office's side. No URL reaches it: Admin's review screen will call it. ---


def apply_correction(row):
    """Runs only when the school office approves."""
    for change in row.payload["changes"]:
        entry = MarkEntry.objects.filter(
            sheet_id=row.target_id, school=row.school, student_id=change["student_id"]
        ).first()
        if entry is None or entry_json(entry) != change["from"]:
            raise ApiError("record_changed", 409)
        entry.mark, entry.absent = change["to"]["mark"], change["to"]["absent"]
        entry.save()
    MarkSheet.objects.filter(pk=row.target_id).update(version=F("version") + 1)


MOVES = {
    MarkSheet.APPROVED: MarkSheet.SUBMITTED,
    MarkSheet.RETURNED: MarkSheet.SUBMITTED,
    MarkSheet.PUBLISHED: MarkSheet.APPROVED,
}


@transaction.atomic
def review_sheet(*, admin, sheet_id, status, note="", ip=None):
    """Approve, return or publish a submitted mark sheet of the admin's own school."""
    if admin.role != Role.SCHOOL_ADMIN:
        raise ApiError("not_allowed", 403)
    sheet = MarkSheet.objects.select_for_update().filter(pk=sheet_id, school=admin.school).first()
    if sheet is None:
        raise ApiError("not_found", 404)
    before = sheet.status
    if before != MOVES.get(status):
        raise ApiError("already_decided", 409)
    sheet.status, sheet.review_note = status, note
    sheet.version += 1
    sheet.save()
    record_audit(
        school=sheet.school,
        actor=admin,
        action=f"marks.{status}",
        target=sheet,
        changes={"status": [before, status]},
        ip=ip,
    )
    return sheet
