from rest_framework.permissions import BasePermission

from .models import Role


class HasRole(BasePermission):
    """Allow authenticated users whose role is in `allowed_roles` and who belong to a school."""

    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.role in self.allowed_roles
            and user.school_id is not None
        )


class IsSchoolAdmin(HasRole):
    allowed_roles = (Role.SCHOOL_ADMIN,)
