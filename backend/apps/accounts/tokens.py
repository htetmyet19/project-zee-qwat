from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.utils import timezone


class ActivationTokenGenerator(PasswordResetTokenGenerator):
    """One-time account set-up token, valid for PASSWORD_RESET_TIMEOUT.

    The base hash already covers the password hash and last_login, so setting a
    password (or a reset that sets a new unusable one) spends the token. Adding
    is_active also spends it when the account is deactivated.
    """

    key_salt = "apps.accounts.tokens.ActivationTokenGenerator"

    def _make_hash_value(self, user, timestamp):
        return f"{super()._make_hash_value(user, timestamp)}{user.is_active}"

    def _now(self):
        # Django's default is naive local time (datetime.now()), which depends on
        # the host's timezone/DST and disagrees with freezegun's UTC clock. Use
        # naive UTC so issue and check always share one clock.
        return timezone.now().replace(tzinfo=None)


activation_token = ActivationTokenGenerator()
