"""Student and guardian login links, new guardians, and moving a student's fee payer."""

from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditAction
from apps.audit.services import record_audit
from apps.schools.api_base import RuleError

from .models import Guardian, GuardianLink, Student

ACCOUNT_TAKEN = "This account is already linked to another student."
UNLINK_FIRST = "Unlink the current account first."
NO_ACCOUNT = "This student has no linked account."
GUARDIAN_ACCOUNT_TAKEN = "This account is already linked to another guardian."
GUARDIAN_NO_ACCOUNT = "This guardian has no linked account."

# The fields of a guardian.created/updated/deleted audit entry, for the service and the viewset.
GUARDIAN_AUDIT_FIELDS = ("full_name", "name_my", "phone", "email")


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


def create_guardian(*, actor, school, data: dict, ip: str | None = None) -> Guardian:
    """Create a guardian from validated ``data`` and audit ``guardian.created``.

    Runs in the caller's transaction, so a link that then fails removes the guardian too.
    """
    guardian = Guardian.objects.create(school=school, **data)
    record_audit(
        school=school,
        actor=actor,
        action=AuditAction.GUARDIAN_CREATED,
        target=guardian,
        changes={name: [None, getattr(guardian, name)] for name in GUARDIAN_AUDIT_FIELDS},
        ip=ip,
    )
    return guardian


def move_fee_payer(*, actor, student: Student, keep: GuardianLink | None, ip: str | None = None) -> None:
    """Untick every other payer link of ``student`` before ``keep`` (or a new link) is saved as payer.

    The student row is locked first, so two requests making different guardians
    the payer run one after the other and the later one wins. Each unticked link
    is audited ``guardian_link.updated``. The partial unique constraint
    ``one_fee_payer_per_student`` is the backstop.
    """
    with transaction.atomic():
        student = Student.objects.select_for_update().get(pk=student.pk)
        payers = GuardianLink.objects.filter(student=student, pays_fees=True)
        if keep is not None:
            payers = payers.exclude(pk=keep.pk)
        for link in payers:
            link.pays_fees = False
            link.save(update_fields=["pays_fees"])
            record_audit(
                school=student.school,
                actor=actor,
                action=AuditAction.GUARDIAN_LINK_UPDATED,
                target=link,
                changes={"pays_fees": [True, False]},
                ip=ip,
            )


def guardian_login_taken(user: User) -> bool:
    """Whether a guardian already holds this login. A function so the race test can replace it."""
    return Guardian.objects.filter(user=user).exists()


def link_guardian_account(*, actor, guardian: Guardian, user: User, ip: str | None = None) -> Guardian:
    """Link ``user`` to ``guardian`` and audit ``guardian.account_linked``.

    The account row is locked first, then the guardian, so two requests linking
    the same account run one after the other; the one-to-one constraint is the
    backstop. The caller has already checked that ``user`` is an active parent
    login of the guardian's school.
    """
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=user.pk)
        guardian = Guardian.objects.select_for_update().get(pk=guardian.pk)
        if guardian.user_id is not None:
            raise RuleError(UNLINK_FIRST)
        if guardian_login_taken(user):
            raise RuleError(GUARDIAN_ACCOUNT_TAKEN)
        guardian.user = user
        try:
            with transaction.atomic():
                guardian.save(update_fields=["user"])
        except IntegrityError as exc:
            raise RuleError(GUARDIAN_ACCOUNT_TAKEN) from exc
        record_audit(
            school=guardian.school,
            actor=actor,
            action=AuditAction.GUARDIAN_ACCOUNT_LINKED,
            target=guardian,
            changes={"user": [None, user.email]},
            ip=ip,
        )
    return guardian


def unlink_guardian_account(*, actor, guardian: Guardian, ip: str | None = None) -> Guardian:
    """Remove the guardian's login link, keeping the record, and audit ``guardian.account_unlinked``."""
    with transaction.atomic():
        guardian = Guardian.objects.select_for_update().get(pk=guardian.pk)
        if guardian.user_id is None:
            raise RuleError(GUARDIAN_NO_ACCOUNT)
        email = guardian.user.email
        guardian.user = None
        guardian.save(update_fields=["user"])
        record_audit(
            school=guardian.school,
            actor=actor,
            action=AuditAction.GUARDIAN_ACCOUNT_UNLINKED,
            target=guardian,
            changes={"user": [email, None]},
            ip=ip,
        )
    return guardian
