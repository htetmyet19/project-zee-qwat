from drf_spectacular.authentication import SessionScheme
from rest_framework.authentication import SessionAuthentication


class SessionAuthentication401(SessionAuthentication):
    """Session auth that answers 401 (not 403) when the request is not signed in.

    DRF only sends 401 when the first authentication class returns a
    WWW-Authenticate header; plain SessionAuthentication returns none, so
    "signed out" and "not allowed" were both 403. With this class:
    401 = not signed in / session expired, 403 = signed in but not allowed.
    """

    def authenticate_header(self, request):
        return "Session"


class SessionAuthentication401Scheme(SessionScheme):
    """Documents SessionAuthentication401 as cookie auth in the OpenAPI schema."""

    target_class = "apps.accounts.authentication.SessionAuthentication401"
