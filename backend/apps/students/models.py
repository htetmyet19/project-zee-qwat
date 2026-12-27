"""Student records and their dated enrolment in a section for one academic year.

Every row belongs to one school. A student may be linked to one student login
(``user``); unlinking keeps the record. Rules a database constraint can't
express (enrolment dates inside the section's year, an active student on
enrolment) are checked by the API.
"""

from django.conf import settings
from django.db import models
from django.db.models import F, Q


class Gender(models.TextChoices):
    MALE = "male", "Male"
    FEMALE = "female", "Female"
    OTHER = "other", "Other"


class Student(models.Model):
    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="students"
    )
    admission_no = models.CharField(max_length=30)
    full_name = models.CharField(max_length=150)
    name_my = models.CharField(max_length=150, blank=True, default="")
    date_of_birth = models.DateField()
    gender = models.CharField(max_length=10, choices=Gender.choices)
    admission_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="student_record",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["full_name", "admission_no"]
        constraints = [
            models.UniqueConstraint(
                fields=["school", "admission_no"], name="student_admission_no_unique"
            ),
        ]

    def __str__(self):
        return f"{self.full_name} ({self.admission_no})"


class Enrollment(models.Model):
    """A student's place in one section for one academic year, from ``start_date``.

    ``end_date`` is the last day at school, or null while the student is on roll.
    """

    school = models.ForeignKey(
        "schools.School", on_delete=models.PROTECT, related_name="enrollments"
    )
    academic_year = models.ForeignKey(
        "academics.AcademicYear", on_delete=models.PROTECT, related_name="enrollments"
    )
    section = models.ForeignKey(
        "academics.Section", on_delete=models.PROTECT, related_name="enrollments"
    )
    student = models.ForeignKey(Student, on_delete=models.PROTECT, related_name="enrollments")
    roll_no = models.PositiveSmallIntegerField(null=True, blank=True)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)

    class Meta:
        verbose_name = "enrolment"
        verbose_name_plural = "enrolments"
        constraints = [
            models.UniqueConstraint(
                fields=["student", "academic_year"], name="one_enrollment_per_student_per_year"
            ),
            models.UniqueConstraint(
                fields=["section", "roll_no"],
                condition=Q(roll_no__isnull=False),
                name="roll_no_unique_in_section",
            ),
            models.CheckConstraint(
                condition=Q(end_date__isnull=True) | Q(end_date__gte=F("start_date")),
                name="enrollment_end_not_before_start",
            ),
        ]

    def __str__(self):
        return f"{self.student} in {self.section}"
