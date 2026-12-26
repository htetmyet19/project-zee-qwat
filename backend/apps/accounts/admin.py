from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class SchoolUserAdmin(UserAdmin):
    list_display = ("username", "name_en", "role", "school", "is_active")
    list_filter = ("role", "school")
    fieldsets = UserAdmin.fieldsets + (("School", {"fields": ("school", "role", "name_en", "name_my")}),)
    add_fieldsets = UserAdmin.add_fieldsets + (("School", {"fields": ("school", "role", "name_en", "name_my")}),)
