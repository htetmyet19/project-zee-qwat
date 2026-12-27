"""Shared building blocks for the school admin's CRUD APIs.

``AuditedSchoolViewSet`` is the base for every academic and student viewset: it
keeps each view inside the user's school, writes the audit log for every
create, update and delete, and turns blocked deletes and database races into
``400 {"detail": ...}`` instead of a 500.
"""

from collections import Counter

from django.core.exceptions import ImproperlyConfigured
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from rest_framework import serializers, status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.relations import ManyRelatedField, RelatedField
from rest_framework.response import Response

from apps.accounts.permissions import IsSchoolAdmin
from apps.audit.request import get_client_ip
from apps.audit.services import diff_fields, record_audit

from .tenancy import SchoolScopedMixin


class RuleError(Exception):
    """A business rule refused the request. Becomes ``400 {"detail": message, **extra}``."""

    def __init__(self, message: str, extra: dict | None = None):
        super().__init__(message)
        self.message = message
        self.extra = extra or {}


class RuleErrorMixin:
    """Turn a ``RuleError`` raised anywhere in the view (serializers included) into a 400."""

    def handle_exception(self, exc):
        if isinstance(exc, RuleError):
            return Response({"detail": exc.message, **exc.extra}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)


class ReferencePagination(PageNumberPagination):
    """Reference lists (years, grades, subjects...) are small: the screens read one page."""

    page_size = 200


def int_param(request, name: str) -> int | None:
    """A whole-number query parameter, or None when it is absent or empty."""
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None
    try:
        return int(raw)
    except ValueError:
        raise ValidationError({name: ["Enter a whole number."]}) from None


def _queryset_target(field):
    """The field that holds the queryset: the child of a ``many=True`` field."""
    return field.child_relation if isinstance(field, ManyRelatedField) else field


class SchoolScopedFieldsMixin:
    """Scope a serializer's related-field querysets to the requesting user's school.

    Subclasses override ``school_querysets(school)`` to return ``{field name: queryset}``.
    Without a school (drf-spectacular builds serializers with no context or with an
    anonymous user) every writable related field gets an empty queryset instead, so
    schema generation never reads ``request.user.school``. Fields that are read-only
    in this instance are skipped.

    Fails closed: with a school, a writable related field that ``school_querysets``
    doesn't list raises ``ImproperlyConfigured``, because its default queryset would
    accept another school's ids.
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        self.school = getattr(getattr(request, "user", None), "school", None)
        if self.school is None:
            for field in self.fields.values():
                target = _queryset_target(field)
                if not field.read_only and getattr(target, "queryset", None) is not None:
                    target.queryset = target.queryset.model._default_manager.none()
            return
        querysets = self.school_querysets(self.school)
        for name, field in self.fields.items():
            if field.read_only or not isinstance(field, (RelatedField, ManyRelatedField)):
                continue
            if name not in querysets:
                raise ImproperlyConfigured(
                    f"{type(self).__name__}.{name} is a writable related field that "
                    "school_querysets() doesn't scope to the user's school."
                )
            _queryset_target(field).queryset = querysets[name]

    def school_querysets(self, school) -> dict:
        return {}


class SchoolScopedSerializer(SchoolScopedFieldsMixin, serializers.ModelSerializer):
    pass


# Referrers named in a blocked-delete message, in this order; any other model follows.
PROTECTED_ORDER = ("term", "section", "curriculumentry", "teachingassignment", "enrollment")


def protected_detail(instance, exc: ProtectedError) -> dict:
    """The ``{"detail", "used_by"}`` body for a delete that PROTECT blocked."""
    counts = Counter()
    metas = {}
    for obj in exc.protected_objects:
        meta = obj._meta
        counts[meta.model_name] += 1
        metas[meta.model_name] = meta
    known = [name for name in PROTECTED_ORDER if name in counts]
    others = sorted(
        (name for name in counts if name not in PROTECTED_ORDER),
        key=lambda name: str(metas[name].verbose_name),
    )
    keys = known + others
    used_by = ", ".join(f"{metas[name].verbose_name_plural} ({counts[name]})" for name in keys)
    return {
        "detail": f"Can't delete this {instance._meta.verbose_name}. It is still used by: {used_by}.",
        "used_by": {name: counts[name] for name in keys},
    }


class AuditedSchoolViewSet(SchoolScopedMixin, RuleErrorMixin, viewsets.ModelViewSet):
    """CRUD inside the user's school, with an audit entry for every change.

    Subclasses set ``audit_name`` (actions are ``<audit_name>.created`` and so on),
    ``audit_fields`` (the fields recorded in ``changes``) and ``integrity_messages``
    (database constraint name -> the contract message for a race).
    """

    permission_classes = [IsSchoolAdmin]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    audit_name: str = ""
    audit_fields: tuple[str, ...] = ()
    integrity_messages: dict[str, str] = {}

    def snapshot(self, instance) -> dict:
        """``{field: value}`` for ``audit_fields``; foreign keys as ids."""
        meta = instance._meta
        return {name: getattr(instance, meta.get_field(name).attname) for name in self.audit_fields}

    def before_save(self, serializer) -> None:
        """Called inside the atomic block, before saving, on create and update."""

    def audit(self, action: str, instance, changes: dict) -> None:
        record_audit(
            school=self.request.user.school,
            actor=self.request.user,
            action=f"{self.audit_name}.{action}",
            target=instance,
            changes=changes,
            ip=get_client_ip(self.request),
        )

    def _integrity_rule_error(self, exc: IntegrityError) -> RuleError | None:
        text = str(exc)
        for constraint, message in self.integrity_messages.items():
            if constraint in text:
                return RuleError(message)
        return None

    def perform_create(self, serializer):
        try:
            with transaction.atomic():
                self.before_save(serializer)
                super().perform_create(serializer)
                after = self.snapshot(serializer.instance)
                self.audit("created", serializer.instance, {k: [None, v] for k, v in after.items()})
        except IntegrityError as exc:  # outside the atomic block: the savepoint has rolled back
            rule_error = self._integrity_rule_error(exc)
            if rule_error is None:
                raise
            raise rule_error from exc

    def perform_update(self, serializer):
        before = self.snapshot(serializer.instance)
        try:
            with transaction.atomic():
                self.before_save(serializer)
                super().perform_update(serializer)
                changes = diff_fields(before, self.snapshot(serializer.instance))
                if changes:
                    self.audit("updated", serializer.instance, changes)
        except IntegrityError as exc:
            rule_error = self._integrity_rule_error(exc)
            if rule_error is None:
                raise
            raise rule_error from exc

    def perform_destroy(self, instance):
        try:
            with transaction.atomic():
                before = self.snapshot(instance)
                self.audit("deleted", instance, {k: [v, None] for k, v in before.items()})
                instance.delete()
        except ProtectedError as exc:  # outside the atomic block: the audit entry has rolled back
            detail = protected_detail(instance, exc)
            raise RuleError(detail["detail"], {"used_by": detail["used_by"]}) from exc
