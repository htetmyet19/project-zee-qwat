from typing import Literal

from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower
from django.utils import timezone

from .managers import UserManager


class Role(models.TextChoices):
    SUPER_ADMIN = "super_admin", "Super admin"
    SCHOOL_ADMIN = "school_admin", "School admin"
    FINANCE = "finance", "Finance"
    FACULTY = "faculty", "Faculty"
    STUDENT = "student", "Student"
    PARENT = "parent", "Parent"


class User(AbstractBaseUser, PermissionsMixin):
    LANGUAGES = [("en", "English"), ("my", "Burmese")]

    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=30, blank=True)
    role = models.CharField(max_length=20, choices=Role.choices)
    school = models.ForeignKey(
        "schools.School",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="users",
    )
    preferred_language = models.CharField(max_length=2, choices=LANGUAGES, default="en")
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        constraints = [
            models.UniqueConstraint(Lower("email"), name="user_email_ci_unique"),
            models.CheckConstraint(
                condition=Q(role="super_admin", school__isnull=True)
                | (~Q(role="super_admin") & Q(school__isnull=False)),
                name="user_school_matches_role",
            ),
        ]

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        super().save(*args, **kwargs)

    @property
    def status(self) -> Literal["active", "pending", "inactive"]:
        if not self.is_active:
            return "inactive"
        if not self.has_usable_password():
            return "pending"  # created or reset, waiting for the user to set a password
        return "active"

    def __str__(self):
        return self.email


class LoginEvent(models.Model):
    user = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="login_events",
    )
    school = models.ForeignKey(
        "schools.School",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="+",
    )
    email = models.EmailField()
    success = models.BooleanField()
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["email", "created_at"])]  # lockout lookup

    def __str__(self):
        return f"{self.email} {'ok' if self.success else 'failed'} {self.created_at:%Y-%m-%d %H:%M}"
