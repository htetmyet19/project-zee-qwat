from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone

from apps.audit.services import record_audit
from apps.integration.decisions import on_approve
from apps.integration.directory import audit, notify, plain, roster, taught_filter
from apps.integration.errors import ApiError
from apps.integration.forms import parse_number, parse_uuid
from apps.integration.models import ReviewRequest

from .models import ExamPaper, MarkEntry, MarkSheet

OPEN = (MarkSheet.DRAFT, MarkSheet.RETURNED)


def papers(teacher):
    return (
        ExamPaper.objects.filter(taught_filter(teacher), exam__is_published=True)
        .select_related("exam", "class_section", "subject", "sheet")
        .order_by("-date", "class_section__grade", "class_section__section")
    )


def require_paper(teacher, paper_id):
    paper = papers(teacher).filter(pk=paper_id).first()
    if paper is None:
        raise ApiError("paper_not_assigned", 404)
    return paper


def sheet_of(paper):
    return MarkSheet.objects.filter(paper=paper).first()


def students_for(paper):
    return roster(paper.class_section, paper.date)


def entry_json(entry):
    return {"mark": plain(entry.mark), "absent": entry.absent}


def read_marks(paper, raw, student_ids, require_all):
    """{student_id: (mark, absent)} for filled rows. Reports every bad row at once; writes nothing."""
    if not isinstance(raw, list) or len(raw) > 500:
        raise ApiError("invalid_request")
    marks, errors, seen = {}, {}, set()
    for item in raw:
        pk = parse_uuid(item.get("student_id")) if isinstance(item, dict) else None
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
                sheet = MarkSheet.objects.create(school=teacher.school, paper=paper, updated_by=teacher.staff)
        except IntegrityError as error:
            raise ApiError("marks_changed", 409) from error
    else:
        sheet.version += 1
    sheet.updated_by = teacher.staff
    if submit:
        sheet.status, sheet.submitted_at = MarkSheet.SUBMITTED, timezone.now()
    sheet.save()
    sheet.entries.all().delete()
    MarkEntry.objects.bulk_create(
        MarkEntry(school=teacher.school, sheet=sheet, student_id=pk, mark=mark, absent=absent)
        for pk, (mark, absent) in marks.items()
    )
    audit(teacher, "marks.submitted" if submit else "marks.draft_saved", sheet)
    return sheet


@transaction.atomic
def request_correction(teacher, paper_id, reason, raw_changes):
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
    if ReviewRequest.objects.filter(kind="marks_correction", target_id=sheet.pk, status="pending").exists():
        raise ApiError("correction_pending", 409)
    row = ReviewRequest.objects.create(
        school=teacher.school,
        staff=teacher.staff,
        kind="marks_correction",
        target_id=sheet.pk,
        reason=reason,
        payload={"changes": changes},
    )
    audit(teacher, "marks.correction_requested", sheet)
    return row


# --- Admin's side. Reached only from tests and `manage.py dev_admin`. ---------


@on_approve("marks_correction")
def apply_correction(row):
    for change in row.payload["changes"]:
        entry = MarkEntry.objects.get(
            sheet_id=row.target_id, school=row.school, student_id=change["student_id"]
        )
        if entry_json(entry) != change["from"]:
            raise ApiError("record_changed", 409)
        entry.mark, entry.absent = change["to"]["mark"], change["to"]["absent"]
        entry.save()
    MarkSheet.objects.filter(pk=row.target_id).update(version=F("version") + 1)


MOVES = {
    MarkSheet.APPROVED: (MarkSheet.SUBMITTED,),
    MarkSheet.RETURNED: (MarkSheet.SUBMITTED,),
    MarkSheet.PUBLISHED: (MarkSheet.APPROVED,),
}


@transaction.atomic
def admin_move_sheet(sheet_id, status, note="", admin=None):
    sheet = (
        MarkSheet.objects.select_for_update().select_related("updated_by__school").filter(pk=sheet_id).first()
    )
    if sheet is None:
        raise ApiError("not_found", 404)
    if sheet.status not in MOVES[status]:
        raise ApiError("already_decided", 409)
    sheet.status, sheet.review_note = status, note
    sheet.version += 1
    sheet.save()
    notify(sheet.updated_by, f"marks_{status}", "/faculty/marks")
    record_audit(school=sheet.school, actor=admin, action=f"marks.{status}", target=sheet)
    return sheet
