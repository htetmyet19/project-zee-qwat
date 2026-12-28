from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder
from django.db import models


class AuditAction(models.TextChoices):
    USER_CREATED = "user.created", "User created"
    USER_UPDATED = "user.updated", "User updated"
    USER_ROLE_CHANGED = "user.role_changed", "User role changed"
    USER_ACTIVATED = "user.activated", "User activated"
    USER_DEACTIVATED = "user.deactivated", "User deactivated"
    USER_PASSWORD_RESET = "user.password_reset", "User password reset"
    ACCOUNT_SET_UP = "user.account_set_up", "Account set up"
    ACADEMIC_YEAR_CREATED = "academic_year.created", "Academic year created"
    ACADEMIC_YEAR_UPDATED = "academic_year.updated", "Academic year updated"
    ACADEMIC_YEAR_DELETED = "academic_year.deleted", "Academic year deleted"
    ACADEMIC_YEAR_SET_CURRENT = "academic_year.set_current", "Academic year set as current"
    TERM_CREATED = "term.created", "Term created"
    TERM_UPDATED = "term.updated", "Term updated"
    TERM_DELETED = "term.deleted", "Term deleted"
    GRADE_CREATED = "grade.created", "Grade created"
    GRADE_UPDATED = "grade.updated", "Grade updated"
    GRADE_DELETED = "grade.deleted", "Grade deleted"
    SECTION_CREATED = "section.created", "Section created"
    SECTION_UPDATED = "section.updated", "Section updated"
    SECTION_DELETED = "section.deleted", "Section deleted"
    SUBJECT_CREATED = "subject.created", "Subject created"
    SUBJECT_UPDATED = "subject.updated", "Subject updated"
    SUBJECT_DELETED = "subject.deleted", "Subject deleted"
    CURRICULUM_UPDATED = "curriculum.updated", "Curriculum updated"
    TEACHING_ASSIGNMENT_CREATED = "teaching_assignment.created", "Teaching assignment created"
    TEACHING_ASSIGNMENT_UPDATED = "teaching_assignment.updated", "Teaching assignment updated"
    TEACHING_ASSIGNMENT_DELETED = "teaching_assignment.deleted", "Teaching assignment deleted"
    STUDENT_CREATED = "student.created", "Student created"
    STUDENT_UPDATED = "student.updated", "Student updated"
    STUDENT_DELETED = "student.deleted", "Student deleted"
    STUDENT_ACCOUNT_LINKED = "student.account_linked", "Student account linked"
    STUDENT_ACCOUNT_UNLINKED = "student.account_unlinked", "Student account unlinked"
    # Guardians and their links to students (admin slice 5).
    GUARDIAN_CREATED = "guardian.created", "Guardian created"
    GUARDIAN_UPDATED = "guardian.updated", "Guardian updated"
    GUARDIAN_DELETED = "guardian.deleted", "Guardian deleted"
    GUARDIAN_ACCOUNT_LINKED = "guardian.account_linked", "Guardian account linked"
    GUARDIAN_ACCOUNT_UNLINKED = "guardian.account_unlinked", "Guardian account unlinked"
    GUARDIAN_LINK_CREATED = "guardian_link.created", "Guardian linked to student"
    GUARDIAN_LINK_UPDATED = "guardian_link.updated", "Guardian link updated"
    GUARDIAN_LINK_DELETED = "guardian_link.deleted", "Guardian unlinked from student"
    ENROLLMENT_CREATED = "enrollment.created", "Enrolment created"
    ENROLLMENT_UPDATED = "enrollment.updated", "Enrolment updated"
    ENROLLMENT_DELETED = "enrollment.deleted", "Enrolment deleted"
    # Faculty: teachers' work and the school office's decisions (faculty PR 2)
    ATTENDANCE_SUBMITTED = "attendance.submitted", "Attendance submitted"
    ASSIGNMENT_PUBLISHED = "assignment.published", "Homework published"
    SUBMISSION_RETURNED = "submission.returned", "Homework checked and returned"
    RESOURCE_PUBLISHED = "resource.published", "Teaching file published"
    RESOURCE_ARCHIVED = "resource.archived", "Teaching file archived"
    QUESTION_PAPER_SUBMITTED = "question_paper.submitted", "Question paper submitted"
    MARKS_SUBMITTED = "marks.submitted", "Marks submitted"
    MARKS_RETURNED = "marks.returned", "Marks returned for changes"
    MARKS_APPROVED = "marks.approved", "Marks approved"
    MARKS_PUBLISHED = "marks.published", "Marks published"
    STUDENT_REMARK_CREATED = "student_remark.created", "Student remark added"
    TEACHER_REQUEST_CREATED = "teacher_request.created", "Teacher request sent"
    TEACHER_REQUEST_APPROVED = "teacher_request.approved", "Teacher request approved"
    TEACHER_REQUEST_REJECTED = "teacher_request.rejected", "Teacher request refused"
    # School settings (admin slice 7).
    SCHOOL_SETTINGS_UPDATED = "school_settings.updated", "School settings updated"
    # Faculty management (admin slice 6)
    STAFF_CREATED = "staff.created", "Staff record created"
    STAFF_UPDATED = "staff.updated", "Staff record updated"
    STAFF_DELETED = "staff.deleted", "Staff record deleted"
    STAFF_ACCOUNT_LINKED = "staff.account_linked", "Staff login linked"
    STAFF_ACCOUNT_UNLINKED = "staff.account_unlinked", "Staff login unlinked"
    STAFF_ATTENDANCE_CREATED = "staff_attendance.created", "Staff attendance marked"
    STAFF_ATTENDANCE_UPDATED = "staff_attendance.updated", "Staff attendance changed"
    STAFF_ATTENDANCE_DELETED = "staff_attendance.deleted", "Staff attendance cleared"
    STAFF_ATTENDANCE_MONTH_CLOSED = "staff_attendance.month_closed", "Staff attendance month closed"


class AuditLog(models.Model):
    school = models.ForeignKey(
        "schools.School",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="audit_logs",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    action = models.CharField(max_length=50)
    target_type = models.CharField(max_length=50)
    target_id = models.CharField(max_length=64)
    # DjangoJSONEncoder stores date/datetime/Decimal/UUID values as strings.
    changes = models.JSONField(default=dict, blank=True, encoder=DjangoJSONEncoder)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.action} {self.target_type}:{self.target_id}"
