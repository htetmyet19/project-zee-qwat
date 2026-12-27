"""Linking a student record to a student login, and unlinking it."""

from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditAction
from apps.audit.services import record_audit
from apps.schools.api_base import RuleError

from .models import Student

ACCOUNT_TAKEN = "This account is already linked to another student."
UNLINK_FIRST = "Unlink the current account first."
NO_ACCOUNT = "This student has no linked account."


def link_account(*, actor, student: Student, user: User, ip: str | None = None) -> Student:
    """Link ``user`` to ``student`` and audit ``student.account_linked``.

    The account row is locked first, then the student, so two requests linking
    the same account run one after the other; the one-to-one constraint is the
    backstop. The caller has already checked that ``user`` is an active student
    login of the student's school.
    """
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=user.pk)
        student = Student.objects.select_for_update().get(pk=student.pk)
        if student.user_id is not None:
            raise RuleError(UNLINK_FIRST)
        if Student.objects.filter(user=user).exists():
            raise RuleError(ACCOUNT_TAKEN)
        student.user = user
        try:
            with transaction.atomic():
                student.save(update_fields=["user"])
        except IntegrityError as exc:
            raise RuleError(ACCOUNT_TAKEN) from exc
        record_audit(
            school=student.school,
            actor=actor,
            action=AuditAction.STUDENT_ACCOUNT_LINKED,
            target=student,
            changes={"user": [None, user.email]},
            ip=ip,
        )
    return student


def unlink_account(*, actor, student: Student, ip: str | None = None) -> Student:
    """Remove the student's login link and audit ``student.account_unlinked``."""
    with transaction.atomic():
        student = Student.objects.select_for_update().get(pk=student.pk)
        if student.user_id is None:
            raise RuleError(NO_ACCOUNT)
        email = student.user.email
        student.user = None
        student.save(update_fields=["user"])
        record_audit(
            school=student.school,
            actor=actor,
            action=AuditAction.STUDENT_ACCOUNT_UNLINKED,
            target=student,
            changes={"user": [email, None]},
            ip=ip,
        )
    return student
