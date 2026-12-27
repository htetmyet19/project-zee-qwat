"""A school's academic structure: years and terms, grades, sections, subjects,
the curriculum, and who teaches what.

Every row belongs to one school, and every foreign key uses PROTECT so that a
record other rows depend on can't be deleted. Rules a database constraint
can't express (a term inside its year, terms that don't overlap, a teacher who
is active faculty) are checked by the API.
"""

from django.conf import settings
from django.db import models
from django.db.models import F, Q


class AcademicYear(models.Model):
    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="academic_years"
    )
    name = models.CharField(max_length=20)
    name_my = models.CharField(max_length=40, blank=True, default="")
    start_date = models.DateField()
    end_date = models.DateField()
    is_current = models.BooleanField(default=False)

    class Meta:
        ordering = ["-start_date"]
        verbose_name = "academic year"
        constraints = [
            models.UniqueConstraint(fields=["school", "name"], name="academic_year_name_unique"),
            models.UniqueConstraint(
                fields=["school"], condition=Q(is_current=True), name="one_current_year_per_school"
            ),
            models.CheckConstraint(
                condition=Q(start_date__lt=F("end_date")), name="academic_year_start_before_end"
            ),
        ]

    def __str__(self):
        return self.name


class Term(models.Model):
    school = models.ForeignKey("schools.School", on_delete=models.PROTECT, related_name="terms")
    academic_year = models.ForeignKey(
        AcademicYear, on_delete=models.PROTECT, related_name="terms"
    )
    name = models.CharField(max_length=50)
    name_my = models.CharField(max_length=100, blank=True, default="")
    start_date = models.DateField()
    end_date = models.DateField()

    class Meta:
        ordering = ["start_date"]
        constraints = [
            models.UniqueConstraint(
                fields=["academic_year", "name"], name="term_name_unique_in_year"
            ),
            models.CheckConstraint(
                condition=Q(start_date__lt=F("end_date")), name="term_start_before_end"
            ),
        ]

    def __str__(self):
        return self.name


class Grade(models.Model):
    school = models.ForeignKey("schools.School", on_delete=models.PROTECT, related_name="grades")
    name = models.CharField(max_length=50)
    name_my = models.CharField(max_length=100, blank=True, default="")
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "name"]
        constraints = [
            models.UniqueConstraint(fields=["school", "name"], name="grade_name_unique"),
        ]

    def __str__(self):
        return self.name


class Section(models.Model):
    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="sections"
    )
    academic_year = models.ForeignKey(
        AcademicYear, on_delete=models.PROTECT, related_name="sections"
    )
    grade = models.ForeignKey(Grade, on_delete=models.PROTECT, related_name="sections")
    name = models.CharField(max_length=20)
    name_my = models.CharField(max_length=40, blank=True, default="")
    room = models.CharField(max_length=30, blank=True, default="")
    class_teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="class_sections",
    )

    class Meta:
        ordering = ["grade__order", "grade__name", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["academic_year", "grade", "name"], name="section_unique_in_year"
            ),
        ]

    def __str__(self):
        return self.display_name

    @property
    def display_name(self) -> str:
        return f"{self.grade.name} {self.name}"

    @property
    def display_name_my(self) -> str:
        """The Burmese label. Each part falls back to its English name when blank."""
        return f"{self.grade.name_my or self.grade.name} {self.name_my or self.name}"


class Subject(models.Model):
    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="subjects"
    )
    name = models.CharField(max_length=100)
    name_my = models.CharField(max_length=150, blank=True, default="")
    code = models.CharField(max_length=20, blank=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["school", "name"], name="subject_name_unique"),
            models.UniqueConstraint(
                fields=["school", "code"], condition=~Q(code=""), name="subject_code_unique"
            ),
        ]

    def __str__(self):
        return self.name


class CurriculumEntry(models.Model):
    """One subject taught in one grade in one academic year."""

    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="curriculum_entries"
    )
    academic_year = models.ForeignKey(
        AcademicYear, on_delete=models.PROTECT, related_name="curriculum"
    )
    grade = models.ForeignKey(Grade, on_delete=models.PROTECT, related_name="curriculum")
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="curriculum")

    class Meta:
        verbose_name_plural = "curriculum entries"
        constraints = [
            models.UniqueConstraint(
                fields=["academic_year", "grade", "subject"], name="curriculum_entry_unique"
            ),
        ]

    def __str__(self):
        return f"{self.academic_year} {self.grade}: {self.subject}"


class TeachingAssignment(models.Model):
    """The teacher of one subject in one section."""

    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="teaching_assignments"
    )
    academic_year = models.ForeignKey(
        AcademicYear, on_delete=models.PROTECT, related_name="teaching_assignments"
    )
    section = models.ForeignKey(
        Section, on_delete=models.PROTECT, related_name="teaching_assignments"
    )
    subject = models.ForeignKey(
        Subject, on_delete=models.PROTECT, related_name="teaching_assignments"
    )
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="teaching_assignments"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["section", "subject"], name="one_teacher_per_section_subject"
            ),
        ]

    def __str__(self):
        return f"{self.section} {self.subject}: {self.teacher}"
