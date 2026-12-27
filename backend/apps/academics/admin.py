from django.contrib import admin

from .models import (
    AcademicYear,
    CurriculumEntry,
    Grade,
    Section,
    Subject,
    TeachingAssignment,
    Term,
)


@admin.register(AcademicYear)
class AcademicYearAdmin(admin.ModelAdmin):
    list_display = ("name", "school", "start_date", "end_date", "is_current")
    list_filter = ["school"]


@admin.register(Term)
class TermAdmin(admin.ModelAdmin):
    list_display = ("name", "academic_year", "school", "start_date", "end_date")
    list_filter = ["school"]


@admin.register(Grade)
class GradeAdmin(admin.ModelAdmin):
    list_display = ("name", "school", "order")
    list_filter = ["school"]


@admin.register(Section)
class SectionAdmin(admin.ModelAdmin):
    list_display = ("__str__", "academic_year", "school", "room", "class_teacher")
    list_filter = ["school"]


@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "school")
    list_filter = ["school"]


@admin.register(CurriculumEntry)
class CurriculumEntryAdmin(admin.ModelAdmin):
    list_display = ("academic_year", "grade", "subject", "school")
    list_filter = ["school"]


@admin.register(TeachingAssignment)
class TeachingAssignmentAdmin(admin.ModelAdmin):
    list_display = ("section", "subject", "teacher", "academic_year", "school")
    list_filter = ["school"]
