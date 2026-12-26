from apps.accounts.models import Role
from apps.accounts.permissions import HasRole


class IsStudent(HasRole):
    allowed_roles = (Role.STUDENT,)
