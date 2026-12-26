"""Private uploads: checked by content, stored under random names, never public."""

import re
import uuid
from pathlib import PurePath

from django.core.files.base import ContentFile
from django.http import FileResponse

from apps.integration.errors import ApiError

from .models import StoredFile

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
ZIP = (b"PK\x03\x04",)
ALLOWED = {
    ".pdf": ("application/pdf", (b"%PDF-",)),
    ".png": ("image/png", (b"\x89PNG\r\n\x1a\n",)),
    ".jpg": ("image/jpeg", (b"\xff\xd8\xff",)),
    ".jpeg": ("image/jpeg", (b"\xff\xd8\xff",)),
    ".docx": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP),
    ".pptx": ("application/vnd.openxmlformats-officedocument.presentationml.presentation", ZIP),
}


def store(teacher, upload) -> StoredFile:
    if upload is None:
        raise ApiError("validation_failed", fields={"file": "required"})
    if upload.size > MAX_UPLOAD_BYTES:
        raise ApiError(
            "validation_failed",
            fields={"file": "file_too_large"},
            params={"mb": MAX_UPLOAD_BYTES // 2**20},
        )
    extension = PurePath(upload.name).suffix.lower()
    content = upload.read()
    if extension not in ALLOWED or not content.startswith(ALLOWED[extension][1]):
        raise ApiError("validation_failed", fields={"file": "file_type_not_allowed"})
    name = re.sub(r'[\x00-\x1f\x7f/\\:*?"<>|]', "", PurePath(upload.name).stem).strip()[:120] or "file"
    row = StoredFile(
        school=teacher.school,
        owner=teacher.staff,
        name=f"{name}{extension}",
        content_type=ALLOWED[extension][0],
        size=len(content),
    )
    row.file.save(f"{teacher.school.pk}/{uuid.uuid4().hex}{extension}", ContentFile(content), save=False)
    row.save()
    return row


def own_file(teacher, file_id):
    """A file this teacher uploaded, ready to attach to something."""
    if file_id is None:
        return None
    row = StoredFile.objects.filter(pk=file_id, school=teacher.school, owner=teacher.staff).first()
    if row is None:
        raise ApiError("validation_failed", fields={"file_id": "file_not_found"})
    return row


def file_json(row):
    return {"id": row.pk, "name": row.name, "size": row.size} if row else None


def download(row):
    try:
        handle = row.file.open("rb")
    except FileNotFoundError as error:
        raise ApiError("file_missing", 404) from error
    response = FileResponse(handle, as_attachment=True, filename=row.name, content_type=row.content_type)
    response["Cache-Control"] = "private, no-store"
    return response
