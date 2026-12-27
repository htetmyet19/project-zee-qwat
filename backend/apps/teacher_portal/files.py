"""Private uploads: checked by content, stored under random names, never public."""

import re
import uuid
from pathlib import PurePath

from django.conf import settings
from django.http import FileResponse

from .errors import ApiError
from .models import TeacherFile

ZIP = b"PK\x03\x04"
ALLOWED = {
    ".pdf": ("application/pdf", b"%PDF-"),
    ".png": ("image/png", b"\x89PNG\r\n\x1a\n"),
    ".jpg": ("image/jpeg", b"\xff\xd8\xff"),
    ".jpeg": ("image/jpeg", b"\xff\xd8\xff"),
    ".docx": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP),
    ".pptx": ("application/vnd.openxmlformats-officedocument.presentationml.presentation", ZIP),
}


def store(teacher, upload) -> TeacherFile:
    if not hasattr(upload, "read"):
        raise ApiError("validation_failed", fields={"file": "required"})
    limit = settings.MAX_UPLOAD_BYTES
    if upload.size > limit:
        raise ApiError("validation_failed", fields={"file": "file_too_large"}, params={"mb": limit // 2**20})
    extension = PurePath(upload.name).suffix.lower()
    content_type, signature = ALLOWED.get(extension, ("", b""))
    start = upload.read(8)
    upload.seek(0)
    if not signature or not start.startswith(signature):
        raise ApiError("validation_failed", fields={"file": "file_type_not_allowed"})
    name = re.sub(r'[\x00-\x1f\x7f/\\:*?"<>|]', "", PurePath(upload.name).stem).strip()[:120] or "file"
    row = TeacherFile(
        school=teacher.school,
        owner=teacher.user,
        name=f"{name}{extension}",
        content_type=content_type,
        size=upload.size,
    )
    row.file.save(f"{uuid.uuid4().hex}{extension}", upload, save=False)
    row.save()
    return row


def own_file(teacher, file_id):
    """A file this teacher uploaded, ready to attach to something."""
    if file_id is None:
        return None
    row = TeacherFile.objects.filter(pk=file_id, school=teacher.school, owner=teacher.user).first()
    if row is None:
        raise ApiError("validation_failed", fields={"file_id": "file_not_found"})
    return row


def file_json(row):
    return {"id": str(row.pk), "name": row.name, "size": row.size} if row else None


def download(row):
    try:
        handle = row.file.open("rb")
    except FileNotFoundError as error:
        raise ApiError("file_missing", 404) from error
    response = FileResponse(handle, as_attachment=True, filename=row.name, content_type=row.content_type)
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response
