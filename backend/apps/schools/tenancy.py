class SchoolScopedMixin:
    """Limit a DRF generic view's queryset to the requesting user's school.

    Rows from other schools are invisible, so detail lookups for them 404.
    A user without a school (super_admin) sees nothing through these views.
    """

    school_field = "school"

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.school_id is None:
            return queryset.none()
        return queryset.filter(**{self.school_field: user.school})
