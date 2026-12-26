import pytest
from rest_framework import generics, serializers
from rest_framework.test import APIRequestFactory, force_authenticate

from apps.accounts.models import Role, User
from apps.accounts.permissions import IsSchoolAdmin
from apps.schools.tenancy import SchoolScopedMixin


class _UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email"]


class _ScopedUserList(SchoolScopedMixin, generics.ListAPIView):
    queryset = User.objects.all()
    serializer_class = _UserSerializer
    permission_classes = [IsSchoolAdmin]
    pagination_class = None  # global PageNumberPagination would wrap rows in "results"


def _request_for(user):
    request = APIRequestFactory().get("/scoped/")
    force_authenticate(request, user=user)
    return request


def call_view(user):
    return _ScopedUserList.as_view()(_request_for(user))


def scoped_queryset_for(user):
    view = _ScopedUserList()
    view.request = APIRequestFactory().get("/scoped/")
    view.request.user = user
    return view.get_queryset()


def test_scoped_view_only_returns_own_school(school_admin, make_user, other_school):
    make_user(email="mine@demo.test")
    make_user(email="theirs@other.test", school=other_school)
    emails = {row["email"] for row in call_view(school_admin).data}
    assert emails == {"admin@demo.test", "mine@demo.test"}


def test_scoped_queryset_is_empty_without_school(db):
    su = User.objects.create_superuser("super@zeeqwat.test", "S", "Str0ng-pass-123")
    assert list(scoped_queryset_for(su)) == []


@pytest.mark.parametrize("role", [Role.FACULTY, Role.FINANCE, Role.STUDENT, Role.PARENT])
def test_is_school_admin_denies_other_roles(make_user, role):
    assert call_view(make_user(email=f"{role}@demo.test", role=role)).status_code == 403


def test_is_school_admin_denies_super_admin(db):
    su = User.objects.create_superuser("super@zeeqwat.test", "S", "Str0ng-pass-123")
    assert call_view(su).status_code == 403
