from urllib.parse import urlsplit

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.integration.directory import audit, plain, require_class_subject, taught_filter
from apps.integration.errors import ApiError
from apps.integration.files import own_file
from apps.integration.forms import Form

from .models import Assignment, LearningResource, Submission


def visible(model, teacher):
    """Rows for currently allocated class+subject pairs. Drafts are visible to their author only."""
    return (
        model.objects.filter(taught_filter(teacher))
        .filter(~Q(status="draft") | Q(created_by=teacher.staff))
        .select_related("class_section", "subject")
    )


def get_or_404(rows, pk):
    row = rows.filter(pk=pk).first()
    if row is None:
        raise ApiError("not_found", 404)
    return row


def pending_grading(teacher):
    return Submission.objects.filter(
        assignment__in=visible(Assignment, teacher).filter(status=Assignment.PUBLISHED),
        status=Submission.SUBMITTED,
    )


def keep_or_own_file(teacher, form, row, field):
    file_id = form.id("file_id", required=False)
    if row is not None and file_id is not None and file_id == getattr(row, f"{field}_id"):
        return getattr(row, field)
    return own_file(teacher, file_id)


@transaction.atomic
def save_assignment(teacher, data, pk=None):
    row = get_or_404(visible(Assignment, teacher).select_for_update(of=("self",)), pk) if pk else None
    if row and row.status != Assignment.DRAFT:
        raise ApiError("already_published", 409)
    form = Form(data)
    values = {
        "title": form.text("title", 160),
        "instructions": form.text("instructions", 5000),
        "due_at": form.datetime("due_at", teacher.zone),
        "max_points": form.number("max_points", minimum=1, maximum=1000),
    }
    class_id, subject_id = form.id("class_id"), form.id("subject_id")
    form.check()
    section, subject = require_class_subject(teacher, class_id, subject_id)
    values |= {"class_section": section, "subject": subject}
    values["attachment"] = keep_or_own_file(teacher, form, row, "attachment")
    if row is None:
        row = Assignment(school=teacher.school, created_by=teacher.staff)
    for name, value in values.items():
        setattr(row, name, value)
    row.save()
    return row


@transaction.atomic
def publish_assignment(teacher, pk):
    row = get_or_404(visible(Assignment, teacher).select_for_update(of=("self",)), pk)
    if row.status != Assignment.DRAFT:
        raise ApiError("already_published", 409)
    if row.due_at <= timezone.now():
        raise ApiError("validation_failed", fields={"due_at": "due_in_past"})
    row.status, row.published_at = Assignment.PUBLISHED, timezone.now()
    row.save()
    audit(teacher, "assignment.published", row)
    return row


@transaction.atomic
def grade(teacher, submission_id, data):
    row = (
        Submission.objects.select_for_update(of=("self",))
        .select_related("assignment")
        .filter(pk=submission_id, assignment__in=visible(Assignment, teacher))
        .first()
    )
    if row is None:
        raise ApiError("not_found", 404)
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
    row.points, row.feedback = points, feedback
    if data.get("return") is True:
        row.status, row.returned_at = Submission.RETURNED, timezone.now()
    elif row.status == Submission.RETURNED:
        raise ApiError("already_returned", 409)
    row.save()
    audit(teacher, "submission.returned" if data.get("return") is True else "submission.graded", row)
    return row


def check_link(teacher, url):
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
    except ValueError:
        host, parts = "", None
    allowed = teacher.policy.approved_link_hosts
    if (
        not parts
        or parts.scheme != "https"
        or parts.username is not None
        or not any(host == item or host.endswith(f".{item}") for item in allowed)
    ):
        raise ApiError(
            "validation_failed", fields={"url": "link_not_approved"}, params={"hosts": ", ".join(allowed)}
        )


@transaction.atomic
def save_resource(teacher, data, pk=None):
    row = get_or_404(visible(LearningResource, teacher).select_for_update(of=("self",)), pk) if pk else None
    form = Form(data)
    kind = form.choice("kind", ("note", "worksheet", "link"))
    status = form.choice("status", ("draft", "published"))
    title = form.text("title", 160)
    body = form.text("body", 10000, required=False)
    url = form.text("url", 500, required=kind == "link")
    class_id, subject_id = form.id("class_id"), form.id("subject_id")
    form.check()
    section, subject = require_class_subject(teacher, class_id, subject_id)
    file = keep_or_own_file(teacher, form, row, "file")
    if kind == "link":
        check_link(teacher, url)
        file = None
    else:
        url = ""
        if file is None and (kind == "worksheet" or not body):
            field = "file" if kind == "worksheet" else "body"
            raise ApiError("validation_failed", fields={field: "required"})
    if row is None:
        row = LearningResource(school=teacher.school, created_by=teacher.staff)
    row.class_section, row.subject, row.kind, row.status = section, subject, kind, status
    row.title, row.body, row.url, row.file = title, body, url, file
    row.save()
    audit(teacher, f"resource.{status}", row)
    return row


@transaction.atomic
def archive_resource(teacher, pk):
    row = get_or_404(visible(LearningResource, teacher).select_for_update(of=("self",)), pk)
    row.status = LearningResource.ARCHIVED
    row.save()
    audit(teacher, "resource.archived", row)
    return row
