from urllib.parse import urlsplit

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.teacher_portal.directory import audit, is_taught_by, plain, require_class_subject
from apps.teacher_portal.errors import ApiError
from apps.teacher_portal.files import own_file
from apps.teacher_portal.forms import Form

from .models import Assignment, LearningResource, Submission

# Fixed until schools can choose their own list. Subdomains count too.
APPROVED_LINK_HOSTS = ("wikipedia.org", "khanacademy.org")


def visible(model, teacher):
    """Rows for the class and subject pairs this teacher teaches now. A draft: its author only."""
    return (
        model.objects.filter(is_taught_by(teacher), school=teacher.school)
        .filter(~Q(status="draft") | Q(created_by=teacher.user))
        .select_related("section__grade", "subject")
    )


def get_or_404(rows, pk):
    row = rows.filter(pk=pk).first()
    if row is None:
        raise ApiError("not_found", 404)
    return row


def locked(model, teacher, pk):
    return get_or_404(visible(model, teacher).select_for_update(of=("self",)), pk)


def pending_grading(teacher):
    return Submission.objects.filter(
        assignment__in=visible(Assignment, teacher).filter(status=Assignment.PUBLISHED),
        status=Submission.SUBMITTED,
    )


def chosen_file(teacher, form, row, field):
    """The file already attached, or one the teacher just uploaded."""
    file_id = form.id("file_id", required=False)
    if row is not None and file_id is not None and file_id == getattr(row, f"{field}_id"):
        return getattr(row, field)
    return own_file(teacher, file_id)


@transaction.atomic
def save_assignment(teacher, data, pk=None):
    row = locked(Assignment, teacher, pk) if pk else None
    if row and row.status != Assignment.DRAFT:
        raise ApiError("already_published", 409)
    form = Form(data)
    values = {
        "title": form.text("title", 160),
        "instructions": form.text("instructions", 5000),
        "due_at": form.datetime("due_at"),
        "max_points": form.number("max_points", minimum=1, maximum=1000),
    }
    section_id, subject_id = form.id("class_id"), form.id("subject_id")
    form.check()
    section, subject = require_class_subject(teacher, section_id, subject_id)
    values |= {"section": section, "subject": subject}
    values["attachment"] = chosen_file(teacher, form, row, "attachment")
    if row is None:
        row = Assignment(school=teacher.school, created_by=teacher.user)
    for name, value in values.items():
        setattr(row, name, value)
    row.save()
    return row


@transaction.atomic
def publish_assignment(teacher, pk):
    row = locked(Assignment, teacher, pk)
    if row.status != Assignment.DRAFT:
        raise ApiError("already_published", 409)
    if row.due_at <= timezone.now():
        raise ApiError("validation_failed", fields={"due_at": "due_in_past"})
    row.status, row.published_at = Assignment.PUBLISHED, timezone.now()
    row.save()
    audit(teacher, "assignment.published", row, row.section, row.subject)
    return row


@transaction.atomic
def grade(teacher, submission_id, data):
    row = get_or_404(
        Submission.objects.select_for_update(of=("self",))
        .select_related("assignment__section__grade", "assignment__subject")
        .filter(assignment__in=visible(Assignment, teacher)),
        submission_id,
    )
    form = Form(data)
    points = form.number("points", maximum=row.assignment.max_points)
    feedback = form.text("feedback", 3000, required=False)
    if form.errors.get("points") == "out_of_range":
        raise ApiError(
            "validation_failed",
            fields={"points": "above_maximum"},
            params={"max": plain(row.assignment.max_points)},
        )
    form.check()
    returning = data.get("return") is True
    if row.status == Submission.RETURNED and not returning:
        raise ApiError("already_returned", 409)
    row.points, row.feedback = points, feedback
    if returning:
        row.status, row.returned_at = Submission.RETURNED, timezone.now()
        audit(teacher, "submission.returned", row, row.assignment.section, row.assignment.subject)
    row.save()
    return row


def check_link(url):
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        safe = parts.scheme == "https" and parts.username is None
    except ValueError:
        host, safe = "", False
    if not safe or not any(host == item or host.endswith(f".{item}") for item in APPROVED_LINK_HOSTS):
        raise ApiError(
            "validation_failed",
            fields={"url": "link_not_approved"},
            params={"hosts": ", ".join(APPROVED_LINK_HOSTS)},
        )


@transaction.atomic
def save_resource(teacher, data, pk=None):
    row = locked(LearningResource, teacher, pk) if pk else None
    form = Form(data)
    kind = form.choice("kind", ("note", "worksheet", "link"))
    status = form.choice("status", ("draft", "published"))
    title = form.text("title", 160)
    body = form.text("body", 10000, required=False)
    url = form.text("url", 500, required=kind == "link")
    section_id, subject_id = form.id("class_id"), form.id("subject_id")
    form.check()
    section, subject = require_class_subject(teacher, section_id, subject_id)
    file = chosen_file(teacher, form, row, "file")
    if kind == "link":
        check_link(url)
        file = None
    else:
        url = ""
        if file is None and (kind == "worksheet" or not body):
            field = "file" if kind == "worksheet" else "body"
            raise ApiError("validation_failed", fields={field: "required"})
    if row is None:
        row = LearningResource(school=teacher.school, created_by=teacher.user)
    row.section, row.subject, row.kind, row.status = section, subject, kind, status
    row.title, row.body, row.url, row.file = title, body, url, file
    row.save()
    if status == LearningResource.PUBLISHED:
        audit(teacher, "resource.published", row, section, subject)
    return row


@transaction.atomic
def archive_resource(teacher, pk):
    row = locked(LearningResource, teacher, pk)
    row.status = LearningResource.ARCHIVED
    row.save()
    audit(teacher, "resource.archived", row, row.section, row.subject)
    return row
