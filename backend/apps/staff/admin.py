"""The Django admin can't change what the API guards.

A staff member's school, dates and login are read-only once the record exists
(the API checks dates against marks and closed months, links logins under a
lock, and a record never moves school: its marks stay with the school they were
made in). The login is read-only on the add form too: logins are linked only
from /admin/faculty.
Marks and closed months are read-only: only ``services.py`` writes them.
"""

from django.contrib import admin

from .models import AttendanceMonthClose, StaffAttendance, StaffMember

GUARDED_FIELDS_HELP = "Edit dates and the login in /admin/faculty. A staff record can't move to another school."


@admin.register(StaffMember)
class StaffMemberAdmin(admin.ModelAdmin):
    list_display = ("full_name", "staff_code", "staff_type", "school", "is_active", "user")
    list_filter = ["school", "staff_type", "is_active"]
    search_fields = ["full_name", "staff_code"]

    def get_readonly_fields(self, request, obj=None):
        if obj is not None:
            return ["school", "joined_on", "left_on", "user"]
        return ["user"]

    def get_fieldsets(self, request, obj=None):
        fieldsets = super().get_fieldsets(request, obj)
        if obj is None:
            return fieldsets
        return [(name, {**options, "description": GUARDED_FIELDS_HELP}) for name, options in fieldsets]


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(StaffAttendance)
class StaffAttendanceAdmin(ReadOnlyAdmin):
    list_display = ("staff", "date", "status", "note", "marked_by", "school")
    list_filter = ["school", "status"]


@admin.register(AttendanceMonthClose)
class AttendanceMonthCloseAdmin(ReadOnlyAdmin):
    list_display = ("school", "year", "month", "closed_at", "closed_by")
    list_filter = ["school"]
