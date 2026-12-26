from dataclasses import dataclass
from datetime import datetime, timedelta

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from apps.audit.models import AuditAction
from apps.audit.services import record_audit

from .models import LoginEvent, User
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
    """Build a one-time set-up link for `user` and email it to them."""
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
