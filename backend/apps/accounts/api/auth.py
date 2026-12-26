from django.contrib.auth import authenticate, login, logout
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.request import get_client_ip, get_user_agent

from ..models import User
from ..serializers import ActivateSerializer, LoginSerializer, MeSerializer
from ..services import (
    InvalidActivationLink,
    activate_account,
    is_login_locked,
    record_login_attempt,
)

INVALID_CREDENTIALS = "Invalid email or password."
LOCKED_OUT = "Too many failed attempts. Try again in 15 minutes."
ACCOUNT_ACTIVATED = "Account activated."
INVALID_ACTIVATION_LINK = "This link is invalid or has expired."


@method_decorator(ensure_csrf_cookie, name="get")
class CsrfView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(request=None, responses={200: OpenApiResponse(description="Sets the csrftoken cookie.")})
    def get(self, request):
        return Response(status=status.HTTP_200_OK)


# DRF exempts views from CSRF and only re-checks it for already-authenticated
# sessions, so the anonymous login POST needs explicit protection.
@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        request=LoginSerializer,
        responses={
            200: MeSerializer,
            400: OpenApiResponse(description=INVALID_CREDENTIALS),
            429: OpenApiResponse(description=LOCKED_OUT),
        },
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        password = serializer.validated_data["password"]
        ip = get_client_ip(request)

        # Checked before authenticate(); locked attempts are not recorded, so the
        # lock lifts 15 minutes after the 5th failure.
        if is_login_locked(email, ip):
            return Response({"detail": LOCKED_OUT}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        user = authenticate(request, email=email, password=password)
        user_agent = get_user_agent(request)
        if user is None:
            record_login_attempt(
                email=email,
                user=User.objects.filter(email=email).select_related("school").first(),
                success=False,
                ip=ip,
                user_agent=user_agent,
            )
            return Response({"detail": INVALID_CREDENTIALS}, status=status.HTTP_400_BAD_REQUEST)

        login(request, user)
        record_login_attempt(email=email, user=user, success=True, ip=ip, user_agent=user_agent)
        return Response(MeSerializer(user).data)


# Anonymous POST, so it needs explicit CSRF protection like LoginView.
@method_decorator(csrf_protect, name="dispatch")
class ActivateView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        request=ActivateSerializer,
        responses={
            200: OpenApiResponse(description=ACCOUNT_ACTIVATED),
            400: OpenApiResponse(description=f"{INVALID_ACTIVATION_LINK} Or {{'password': [...], 'password_codes': [...]}} for a weak password."),
        },
    )
    def post(self, request):
        serializer = ActivateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            activate_account(
                uidb64=serializer.validated_data["uid"],
                token=serializer.validated_data["token"],
                password=serializer.validated_data["password"],
                ip=get_client_ip(request),
            )
        except InvalidActivationLink:
            return Response({"detail": INVALID_ACTIVATION_LINK}, status=status.HTTP_400_BAD_REQUEST)
        except DjangoValidationError as exc:
            # `password_codes` (e.g. "password_too_short") lets the frontend
            # translate; `password` keeps Django's English text as a fallback.
            return Response(
                {"password": list(exc.messages), "password_codes": [error.code for error in exc.error_list]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"detail": ACCOUNT_ACTIVATED})


class LogoutView(APIView):
    # AllowAny so an expired session can still "log out"; for a live session,
    # SessionAuthentication enforces the CSRF token.
    permission_classes = [AllowAny]

    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    @extend_schema(responses=MeSerializer)
    def get(self, request):
        return Response(MeSerializer(request.user).data)
