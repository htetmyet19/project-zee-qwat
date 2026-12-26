from django.contrib.auth.models import AbstractUser
from django.db import models


class Role(models.TextChoices):
    ADMIN = "admin", "School admin"
    MANAGER = "manager", "Finance manager"
    ACCOUNTANT = "accountant", "School clerk"
    CASHIER = "cashier", "Cashier"
    FACULTY = "faculty", "Faculty"
    STUDENT = "student", "Student"
    PARENT = "parent", "Parent"


class User(AbstractUser):
    school = models.ForeignKey("schools.School", models.PROTECT, null=True, blank=True, related_name="users")
    role = models.CharField(max_length=12, choices=Role.choices, default=Role.PARENT)
    name_en = models.CharField(max_length=120, blank=True)
    name_my = models.CharField(max_length=120, blank=True)

    def __str__(self):
        return self.name_en or self.username
