from django.contrib.auth import authenticate, login, logout
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.common.errors import fail


def describe(user):
    if not user.is_authenticated:
        return {"user": None}
    school = user.school
    return {
        "user": {
            "id": user.pk,
            "role": user.role,
            "name": {"en": user.name_en or user.username, "my": user.name_my or user.username},
            "school": school
            and {
                "name": {"en": school.name_en, "my": school.name_my},
                "address": {"en": school.address_en, "my": school.address_my},
                "phone": school.phone,
            },
        }
    }


@ensure_csrf_cookie
@api_view(["GET"])
@permission_classes([AllowAny])
def me(request):
    return Response(describe(request.user))


class CsrfCheckedSession(SessionAuthentication):
    """DRF only checks CSRF for signed-in users; the sign-in request itself needs it too."""

    def authenticate(self, request):
        self.enforce_csrf(request)
        return None


class LoginView(APIView):
    authentication_classes = [CsrfCheckedSession]
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        user = authenticate(
            request, username=str(request.data.get("username", "")), password=str(request.data.get("password", ""))
        )
        if user is None:
            fail("The user name or password is not correct.", "အသုံးပြုသူအမည် သို့မဟုတ် စကားဝှက် မမှန်ပါ။")
        login(request, user)
        return Response(describe(user))


@api_view(["POST"])
def logout_view(request):
    logout(request)
    return Response({"user": None})
