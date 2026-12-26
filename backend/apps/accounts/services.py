from datetime import timedelta

from django.utils import timezone

from .models import LoginEvent, User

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
