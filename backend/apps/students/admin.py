from django.contrib import admin

from .models import Enrollment, Guardian, GuardianLink, Student


@admin.register(Student)
class StudentAdmin(admin.ModelAdmin):
    list_display = ("full_name", "admission_no", "school", "is_active", "user")
    list_filter = ["school"]
    search_fields = ["full_name", "admission_no"]


@admin.register(Enrollment)
class EnrollmentAdmin(admin.ModelAdmin):
    list_display = ("student", "section", "academic_year", "roll_no", "start_date", "end_date", "school")
    list_filter = ["school"]


@admin.register(Guardian)
class GuardianAdmin(admin.ModelAdmin):
    # Phones and emails are office-only (spec anti-goal): not even the super admin sees them here.
    list_display = ("full_name", "school", "user")
    list_filter = ["school"]
    search_fields = ["full_name", "name_my"]
    exclude = ("phone", "email")

    def has_add_permission(self, request):
        # Guardians are created only through the API, which requires and normalizes the phone.
        return False


@admin.register(GuardianLink)
class GuardianLinkAdmin(admin.ModelAdmin):
    list_display = ("guardian", "student", "relation", "pays_fees", "teachers_may_contact", "school")
    list_select_related = ("guardian", "student", "school")
    list_filter = ["school"]
