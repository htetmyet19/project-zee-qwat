import pytest
from django.contrib.auth.models import AnonymousUser
from django.core.exceptions import ImproperlyConfigured
from rest_framework import generics, serializers
from rest_framework.test import APIRequestFactory, force_authenticate

from apps.accounts.models import LoginEvent, Role, User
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


# --- write-side isolation (fix wave I2) ---


class _NaiveUserWriteSerializer(serializers.ModelSerializer):
    """Deliberately naive: `school` is writable, as a teammate's `fields="__all__"` would be."""

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "role", "school"]


class _ScopedUserCreate(SchoolScopedMixin, generics.ListCreateAPIView):
    queryset = User.objects.all()
    serializer_class = _NaiveUserWriteSerializer
    permission_classes = [IsSchoolAdmin]
    pagination_class = None


class _ScopedUserDetail(SchoolScopedMixin, generics.RetrieveUpdateAPIView):
    queryset = User.objects.all()
    serializer_class = _NaiveUserWriteSerializer
    permission_classes = [IsSchoolAdmin]


def test_create_ignores_client_chosen_school(school_admin, school, other_school):
    request = APIRequestFactory().post(
        "/scoped/",
        {"email": "new@demo.test", "full_name": "New", "role": Role.FACULTY, "school": other_school.id},
        format="json",
    )
    force_authenticate(request, user=school_admin)
    response = _ScopedUserCreate.as_view()(request)
    assert response.status_code == 201
    assert User.objects.get(email="new@demo.test").school_id == school.id


def test_update_cannot_move_record_to_another_school(school_admin, make_user, school, other_school):
    target = make_user(email="mine@demo.test")
    request = APIRequestFactory().patch(f"/scoped/{target.pk}/", {"school": other_school.id}, format="json")
    force_authenticate(request, user=school_admin)
    response = _ScopedUserDetail.as_view()(request, pk=target.pk)
    assert response.status_code == 200
    target.refresh_from_db()
    assert target.school_id == school.id


def test_update_of_other_schools_record_is_404(school_admin, make_user, other_school):
    theirs = make_user(email="theirs@other.test", school=other_school)
    request = APIRequestFactory().patch(f"/scoped/{theirs.pk}/", {"full_name": "Hacked"}, format="json")
    force_authenticate(request, user=school_admin)
    assert _ScopedUserDetail.as_view()(request, pk=theirs.pk).status_code == 404
    theirs.refresh_from_db()
    assert theirs.full_name == "Test User"


def test_scoped_queryset_is_empty_for_anonymous_user(db):
    assert list(scoped_queryset_for(AnonymousUser())) == []


def test_has_role_denies_unsaved_school_admin_without_school(rf):
    request = rf.get("/scoped/")
    request.user = User(email="x@demo.test", role=Role.SCHOOL_ADMIN, school=None)
    assert IsSchoolAdmin().has_permission(request, view=None) is False


def test_traversal_school_field_filters_reads_and_refuses_unchecked_writes(school_admin, make_user, other_school):
    mine = LoginEvent.objects.create(user=school_admin, email="admin@demo.test", success=True)
    theirs_user = make_user(email="theirs@other.test", school=other_school)
    LoginEvent.objects.create(user=theirs_user, email="theirs@other.test", success=True)

    class _EventsByUserSchool(SchoolScopedMixin, generics.ListCreateAPIView):
        queryset = LoginEvent.objects.all()
        school_field = "user__school"

    view = _EventsByUserSchool()
    view.request = APIRequestFactory().get("/scoped/")
    view.request.user = school_admin
    assert list(view.get_queryset()) == [mine]
    with pytest.raises(ImproperlyConfigured):
        view.perform_create(serializer=None)
