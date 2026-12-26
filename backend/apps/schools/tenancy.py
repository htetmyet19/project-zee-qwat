from django.core.exceptions import ImproperlyConfigured
from rest_framework.exceptions import PermissionDenied


class SchoolScopedMixin:
    """Keep a DRF generic view inside the requesting user's school, for reads AND writes.

    Reads: the queryset is filtered to the user's school, so another school's rows
    are invisible and detail lookups for them return 404. A user without a school
    (super_admin, anonymous) gets an empty queryset.

    Writes: ``perform_create`` and ``perform_update`` save with the user's school,
    so the client can never choose the school on create or move a row to another
    school on update, even if the serializer exposes ``school``.

    Rules for views that use this mixin:

    * The mixin comes FIRST, before the generic view, so its methods win::

          class StudentList(SchoolScopedMixin, generics.ListCreateAPIView): ...

    * In the serializer, make ``school`` read-only (``read_only_fields``) or leave
      it out of ``fields``.
    * Scope EVERY related-field queryset to the user's school (for example in the
      serializer's ``__init__`` using ``self.context["request"].user.school``), or a
      client can link your row to another school's row by id.
    * ``school_field`` may traverse a relation for reads, e.g. ``"student__school"``.
      Such a field is not a direct foreign key, so the mixin cannot set it on save:
      override ``perform_create``/``perform_update`` to check the related object
      belongs to ``request.user.school``. Until you do, writes raise
      ``ImproperlyConfigured``.
    """

    school_field = "school"

    def _user_school_id(self):
        return getattr(self.request.user, "school_id", None)

    def get_queryset(self):
        queryset = super().get_queryset()
        school_id = self._user_school_id()
        if school_id is None:
            return queryset.none()
        return queryset.filter(**{f"{self.school_field}_id": school_id})

    def _save_in_user_school(self, serializer):
        if "__" in self.school_field:
            raise ImproperlyConfigured(
                f"{type(self).__name__}.school_field={self.school_field!r} is not a direct "
                "foreign key; override perform_create/perform_update to check the related "
                "object belongs to request.user.school."
            )
        if self._user_school_id() is None:
            raise PermissionDenied()
        serializer.save(**{self.school_field: self.request.user.school})

    def perform_create(self, serializer):
        self._save_in_user_school(serializer)

    def perform_update(self, serializer):
        self._save_in_user_school(serializer)
