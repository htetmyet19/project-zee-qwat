"""3.13 Settings. Uses the shared User, Django sessions and the shared login history.

Password change and session control are general account features. They sit here
only because `apps.accounts` does not offer them yet.
"""

from django.contrib.auth import get_user_model, password_validation, update_session_auth_hash
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework.response import Response

from apps.accounts.models import LoginEvent
from apps.audit.models import AuditAction

from .api import FacultyView
from .directory import audit
from .forms import Form
from .models import NotificationPreference

GROUPS = ("decisions", "notices", "messages")
BROWSERS = (("Edg", "Edge"), ("Firefox", "Firefox"), ("Chrome", "Chrome"), ("Safari", "Safari"))
SYSTEMS = (
    ("Android", "Android"),
    ("iPhone", "iPhone"),
    ("Windows", "Windows"),
    ("Mac", "macOS"),
    ("Linux", "Linux"),
)


def settings_json(user):
    row = NotificationPreference.objects.filter(user=user).first() or NotificationPreference(user=user)
    return {
        "preferred_language": user.preferred_language,
        "notifications": {name: getattr(row, name) for name in GROUPS},
    }


class SettingsView(FacultyView):
    def get(self, request):
        return Response(settings_json(request.user))

    @transaction.atomic
    def patch(self, request):
        form = Form(request.data)
        user = request.user
        if "preferred_language" in request.data:
            user.preferred_language = form.choice("preferred_language", ("en", "my"))
        wanted = request.data.get("notifications") or {}
        if not isinstance(wanted, dict) or not all(
            name in GROUPS and isinstance(value, bool) for name, value in wanted.items()
        ):
            form.errors["notifications"] = "invalid_choice"
        form.check()
        user.save(update_fields=["preferred_language"])
        if wanted:
            NotificationPreference.objects.update_or_create(user=user, defaults=wanted)
        return Response(settings_json(user))


class PasswordView(FacultyView):
    @transaction.atomic
    def post(self, request):
        form = Form(request.data)
        new = request.data.get("new_password")
        if not request.user.check_password(str(request.data.get("current_password") or "")):
            form.errors["current_password"] = "password_wrong"
        elif not isinstance(new, str) or not new:
            form.errors["new_password"] = "required"
        else:
            try:
                password_validation.validate_password(new, request.user)
            except ValidationError as error:
                form.errors["new_password"] = error.error_list[0].code or "invalid_choice"
        form.check()
        user = get_user_model().objects.select_for_update().get(pk=request.user.pk)
        user.set_password(new)
        user.save(update_fields=["password"])
        # Django ends every other session of this user, because the session hash has changed.
        update_session_auth_hash(request, user)
        audit(self.teacher, AuditAction.USER_PASSWORD_RESET, user)
        return Response(status=204)


def describe_device(agent):
    found = [next((name for mark, name in group if mark in agent), "") for group in (BROWSERS, SYSTEMS)]
    return " · ".join(part for part in found if part)


class SessionsView(FacultyView):
    def get(self, request):
        """The latest sign-ins, from the shared login history."""
        rows = LoginEvent.objects.filter(user=request.user, school=self.teacher.school)[:10]
        return Response(
            [
                {
                    "id": row.pk,
                    "device": describe_device(row.user_agent),
                    "success": row.success,
                    "created_at": self.teacher.stamp(row.created_at),
                }
                for row in rows
            ]
        )

    def delete(self, request):
        """Sign out everywhere except here. Sessions do not record their user, so each live one is read."""
        mine = [
            session.pk
            for session in Session.objects.filter(expire_date__gt=timezone.now()).iterator()
            if session.pk != request.session.session_key
            and session.get_decoded().get("_auth_user_id") == str(request.user.pk)
        ]
        Session.objects.filter(pk__in=mine).delete()
        return Response({"ended": len(mine)})
