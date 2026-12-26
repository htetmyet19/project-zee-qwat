from dataclasses import dataclass
from datetime import datetime, timedelta

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from apps.audit.models import AuditAction
from apps.audit.services import diff_fields, record_audit

from .models import LoginEvent, Role, User
from .tokens import activation_token

LOGIN_MAX_FAILURES = 5
LOGIN_LOCK_WINDOW = timedelta(minutes=15)


def is_login_locked(email: str, ip: str | None) -> bool:
    """True when this email + IP pair has LOGIN_MAX_FAILURES failures inside the window.

    Only failures after the pair's most recent successful login count, so a
    correct sign-in resets the counter.
    """
    attempts = LoginEvent.objects.filter(
        email=email,
        ip_address=ip,  # None matches IS NULL, so unknown-IP attempts share one bucket
        created_at__gte=timezone.now() - LOGIN_LOCK_WINDOW,
    )
    last_success = (
        attempts.filter(success=True).order_by("-created_at").values_list("created_at", flat=True).first()
    )
    failures = attempts.filter(success=False)
    if last_success is not None:
        failures = failures.filter(created_at__gt=last_success)
    return failures.count() >= LOGIN_MAX_FAILURES


def record_login_attempt(
    *,
    email: str,
    user: User | None,
    success: bool,
    ip: str | None,
    user_agent: str,
) -> LoginEvent:
    return LoginEvent.objects.create(
        user=user,
        school=user.school if user else None,
        email=email,
        success=success,
        ip_address=ip,
        user_agent=user_agent,
    )


@dataclass(frozen=True)
class ActivationLink:
    url: str
    expires_at: datetime


class InvalidActivationLink(Exception):
    """The uid/token pair is malformed, expired, already used or for an inactive user."""


ACTIVATION_EMAIL_SUBJECT = "Set up your ZeeQwat account"


def issue_activation_link(user: User) -> ActivationLink:
    """Build a one-time set-up link for `user` and email it to them.

    Only for users without a usable password (new, reset or never set up), so a
    link can never act as a password reset for an account that is in use.
    """
    if user.has_usable_password():
        raise ValueError("Activation links are only issued to users without a usable password.")
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = activation_token.make_token(user)
    url = f"{settings.FRONTEND_URL}/activate?uid={uid}&token={token}"
    expires_at = timezone.now() + timedelta(seconds=settings.PASSWORD_RESET_TIMEOUT)

    school_name = user.school.name if user.school else "ZeeQwat"
    expiry_text = f"{timezone.localtime(expires_at):%d %b %Y, %H:%M} ({settings.TIME_ZONE})"
    body = (
        f"Hello {user.full_name},\n\n"
        f"An account has been set up for you at {school_name}.\n"
        f"Open this link to choose your password:\n\n"
        f"{url}\n\n"
        f"The link works once and expires on {expiry_text}.\n"
    )
    send_mail(ACTIVATION_EMAIL_SUBJECT, body, None, [user.email])
    return ActivationLink(url=url, expires_at=expires_at)


def _lock_user_from_uid(uidb64: str) -> User | None:
    """Decode the uid and lock that user's row (call inside a transaction)."""
    try:
        pk = force_str(urlsafe_base64_decode(uidb64))
        return User.objects.select_related("school").select_for_update(of=("self",)).get(pk=pk)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        return None


def activate_account(*, uidb64: str, token: str, password: str, ip: str | None = None) -> User:
    """Set the password for the user named by a valid activation link.

    Raises InvalidActivationLink, or django.core.exceptions.ValidationError when
    the password fails AUTH_PASSWORD_VALIDATORS. The link is checked first so an
    invalid link never reveals password rules for an account. The user row is
    locked so two simultaneous requests cannot both spend the same link.
    """
    with transaction.atomic():
        user = _lock_user_from_uid(uidb64)
        if user is None or not user.is_active or not activation_token.check_token(user, token):
            raise InvalidActivationLink
        validate_password(password, user=user)
        user.set_password(password)
        user.save(update_fields=["password"])
        record_audit(
            school=user.school,
            actor=user,
            action=AuditAction.ACCOUNT_SET_UP,
            target=user,
            ip=ip,
        )
    return user


# --- User management (school admin) -------------------------------------------


class AccountRuleError(Exception):
    """A business rule refused the change; str(exc) is the message for the user."""


SCHOOL_ROLES = (Role.SCHOOL_ADMIN, Role.FINANCE, Role.FACULTY, Role.STUDENT, Role.PARENT)
EDITABLE_FIELDS = ("email", "full_name", "phone", "role", "preferred_language")

DUPLICATE_EMAIL = "A user with this email already exists."
NO_LONGER_PERMITTED = "You no longer have permission to do this."


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _check_role(role: str) -> None:
    if role not in SCHOOL_ROLES:
        raise AccountRuleError("This role can't be assigned here.")


def _check_email_free(email: str, *, exclude_pk=None) -> None:
    taken = User.objects.filter(email__iexact=email)
    if exclude_pk is not None:
        taken = taken.exclude(pk=exclude_pk)
    if taken.exists():
        raise AccountRuleError(DUPLICATE_EMAIL)


def _save_checking_email(user: User, **save_kwargs) -> None:
    """Save, turning a unique-email race lost to another request into the rule error."""
    try:
        with transaction.atomic():  # savepoint, so the outer transaction stays usable
            user.save(**save_kwargs)
    except IntegrityError as exc:
        # The savepoint rolled back, so we can still query: only a taken email
        # becomes the rule error; any other constraint failure is a real bug.
        if User.objects.filter(email__iexact=user.email).exclude(pk=user.pk).exists():
            raise AccountRuleError(DUPLICATE_EMAIL) from exc
        raise


# Row locks here are FOR NO KEY UPDATE (no_key=True), not FOR UPDATE. Each
# change writes an AuditLog whose `actor` foreign key makes PostgreSQL take
# FOR KEY SHARE on the actor's row. FOR UPDATE conflicts with KEY SHARE, so two
# admins acting on each other could deadlock; NO KEY UPDATE does not (we never
# change a user's primary key) and still serialises the writers.
def _locked_users():
    return User.objects.select_for_update(no_key=True)


def _lock(user: User) -> None:
    """Re-read `user` in place with its row locked (call inside a transaction)."""
    user.refresh_from_db(from_queryset=_locked_users())


def _check_same_school(actor: User, user: User) -> None:
    """Defence in depth: views pass only users from the actor's school (the scoped
    queryset answers 404 first), but no caller may file an audit row for a user
    of another school under the actor's school."""
    if actor.school_id is None or user.school_id != actor.school_id:
        raise ValueError("The user belongs to another school than the actor.")


def _lock_actor_and_target(actor: User, user: User) -> bool:
    """Lock both rows in primary-key order; return whether the actor is still an
    active school admin of their school (call inside a transaction).

    Two admins demoting or deactivating each other at the same moment would
    otherwise both pass the permission check made at the start of their
    requests and leave the school with no active school admin. Locking in
    primary-key order serialises them without deadlocking; the second one then
    sees that its actor has lost the role and is refused. `user` is re-read in
    place; `actor` (often request.user) is left untouched.
    """
    fresh_actor = None
    for pk in sorted({actor.pk, user.pk}):
        if pk == user.pk:
            _lock(user)
        else:
            fresh_actor = _locked_users().get(pk=pk)
    if fresh_actor is None:  # acting on themselves
        fresh_actor = user
    return (
        fresh_actor.is_active
        and fresh_actor.role == Role.SCHOOL_ADMIN
        and fresh_actor.school_id == actor.school_id
    )


def _editable_values(user: User) -> dict:
    return {field: getattr(user, field) for field in EDITABLE_FIELDS}


def create_school_user(
    *,
    actor: User,
    email: str,
    full_name: str,
    role: str,
    phone: str = "",
    preferred_language: str = "en",
    ip: str | None = None,
) -> tuple[User, ActivationLink]:
    """Create a pending user in the actor's school and email them a set-up link."""
    if actor.school_id is None:
        raise ValueError("Only an actor who belongs to a school can create school users.")
    email = _normalize_email(email)
    _check_role(role)
    with transaction.atomic():
        _check_email_free(email)
        user = User(
            email=email,
            full_name=full_name,
            phone=phone,
            role=role,
            preferred_language=preferred_language,
            school=actor.school,
        )
        user.set_unusable_password()
        _save_checking_email(user)
        record_audit(
            school=actor.school,
            actor=actor,
            action=AuditAction.USER_CREATED,
            target=user,
            changes={field: [None, value] for field, value in _editable_values(user).items()},
            ip=ip,
        )
        link = issue_activation_link(user)
    return user, link


def update_school_user(*, actor: User, user: User, changes: dict, ip: str | None = None) -> User:
    """Apply `changes` (EDITABLE_FIELDS only); audit only what actually changed."""
    unknown = sorted(set(changes) - set(EDITABLE_FIELDS))
    if unknown:
        raise ValueError(f"Fields that can't be updated: {', '.join(unknown)}")
    changes = dict(changes)
    if "email" in changes:
        changes["email"] = _normalize_email(changes["email"])
    if "role" in changes:
        _check_role(changes["role"])
    _check_same_school(actor, user)

    with transaction.atomic():
        if "role" in changes:
            # Both rows are locked before the target is read: whether this
            # demotes a school admin is only known after the read, and the
            # locks must be taken in primary-key order. Checked below.
            actor_still_admin = _lock_actor_and_target(actor, user)
        else:
            _lock(user)
        before = _editable_values(user)
        diff = diff_fields(before, {**before, **changes})
        if not diff:
            return user
        if "role" in diff and actor.pk == user.pk:
            raise AccountRuleError("You can't change your own role.")
        if "role" in diff and before["role"] == Role.SCHOOL_ADMIN and not actor_still_admin:
            raise AccountRuleError(NO_LONGER_PERMITTED)
        if "email" in diff:
            _check_email_free(changes["email"], exclude_pk=user.pk)
        for field in diff:
            setattr(user, field, changes[field])
        _save_checking_email(user, update_fields=list(diff))
        record_audit(
            school=actor.school,
            actor=actor,
            action=AuditAction.USER_ROLE_CHANGED if "role" in diff else AuditAction.USER_UPDATED,
            target=user,
            changes=diff,
            ip=ip,
        )
    return user


def deactivate_user(*, actor: User, user: User, ip: str | None = None) -> User:
    """Block sign-in. A pending user's outstanding set-up links die for good."""
    if actor.pk == user.pk:
        raise AccountRuleError("You can't deactivate your own account.")
    _check_same_school(actor, user)
    with transaction.atomic():
        if not _lock_actor_and_target(actor, user):
            raise AccountRuleError(NO_LONGER_PERMITTED)
        if not user.is_active:
            raise AccountRuleError("This user is already inactive.")
        user.is_active = False
        if not user.has_usable_password():
            # The token hash includes is_active, so reactivating would revive old
            # links. A fresh unusable password changes the hash permanently.
            user.set_unusable_password()
        user.save(update_fields=["is_active", "password"])
        record_audit(
            school=actor.school,
            actor=actor,
            action=AuditAction.USER_DEACTIVATED,
            target=user,
            ip=ip,
        )
    return user


def reactivate_user(*, actor: User, user: User, ip: str | None = None) -> tuple[User, ActivationLink | None]:
    """Allow sign-in again; a user who never set a password gets a fresh link."""
    _check_same_school(actor, user)
    with transaction.atomic():
        _lock(user)
        if user.is_active:
            raise AccountRuleError("This user is already active.")
        user.is_active = True
        user.save(update_fields=["is_active"])
        record_audit(
            school=actor.school,
            actor=actor,
            action=AuditAction.USER_ACTIVATED,
            target=user,
            ip=ip,
        )
        link = None if user.has_usable_password() else issue_activation_link(user)
    return user, link


def reset_password(*, actor: User, user: User, ip: str | None = None) -> ActivationLink:
    """Clear the password (killing it and any older link) and email a new link."""
    if actor.pk == user.pk:
        # It would change the actor's session auth hash: signed out mid-action,
        # losing the one-time link. Admins change their own password elsewhere.
        raise AccountRuleError("You can't reset your own password here.")
    _check_same_school(actor, user)
    with transaction.atomic():
        _lock(user)
        if not user.is_active:
            raise AccountRuleError("Activate this user before resetting their password.")
        user.set_unusable_password()
        user.save(update_fields=["password"])
        record_audit(
            school=actor.school,
            actor=actor,
            action=AuditAction.USER_PASSWORD_RESET,
            target=user,
            ip=ip,
        )
        link = issue_activation_link(user)
    return link
