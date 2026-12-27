"""The one door between Faculty code and Admin's classes, subjects and students.

It asks Admin's helpers (section 7a of docs/team-guide.md) and always starts
from the signed-in teacher, so an ID sent by the browser is never proof of
access: unknown and forbidden both answer 404.
"""

from dataclasses import dataclass

from django.db.models import Exists, OuterRef
from django.utils import timezone

from apps.academics.models import AcademicYear
from apps.academics.selectors import (
    assignment_for,
    current_term,
    sections_for_teacher,
    teacher_assignments,
    terms_for_year,
)
from apps.accounts.models import User
from apps.audit.services import record_audit
from apps.students.selectors import current_enrollment, students_for_teacher, students_in_section

from .errors import ApiError


@dataclass
class Teacher:
    """The signed-in teacher during one request."""

    user: User
    ip: str | None = None

    @property
    def school(self):
        return self.user.school

    @property
    def today(self):
        return timezone.localdate()


# --- Classes and subjects -----------------------------------------------------


def years(teacher):
    return AcademicYear.objects.filter(school=teacher.school)


def allocations(teacher, year=None):
    """What this teacher teaches: one row per class and subject."""
    return teacher_assignments(teacher.user, year)


def my_sections(teacher, year=None):
    """Classes where this teacher teaches a subject or is the class teacher."""
    return sections_for_teacher(teacher.user, year)


def require_class(teacher, section_id):
    section = my_sections(teacher).filter(pk=section_id).first()
    if section is None:
        raise ApiError("class_not_assigned", 404)
    return section


def require_class_subject(teacher, section_id, subject_id):
    """(class, subject). Being the class teacher alone gives no rights to a subject."""
    section = my_sections(teacher).filter(pk=section_id).first()
    assignment = section and assignment_for(teacher.user, section, subject_id)
    if assignment is None:
        raise ApiError("subject_not_assigned", 404)
    return section, assignment.subject


def is_taught_by(teacher):
    """Condition for rows with a `section` and a `subject` that this teacher teaches now."""
    return Exists(
        allocations(teacher).filter(section=OuterRef("section"), subject=OuterRef("subject")).order_by()
    )


# --- Terms --------------------------------------------------------------------


def term_on(teacher, date):
    return current_term(teacher.school, date)


def year_terms(teacher):
    return terms_for_year(teacher.school)


# --- Students -----------------------------------------------------------------


def roster(section, on_date=None):
    """The class list by roll number: today's list, or who was in the class on a date."""
    return list(students_in_section(section, on_date=on_date))


def in_roll_order(students, section, on_date):
    """Saved rows in register order. Someone no longer on the list comes last."""
    order = {student.pk: index for index, student in enumerate(roster(section, on_date))}
    return sorted(students, key=lambda item: (order.get(item.pk, len(order)), item.full_name, item.admission_no))


def my_students(teacher):
    return students_for_teacher(teacher.user)


def require_student(teacher, student_id):
    """(student, this year's class), only for a student in one of the teacher's classes."""
    student = my_students(teacher).filter(pk=student_id).first()
    if student is None:
        raise ApiError("student_not_assigned", 404)
    return student, current_enrollment(student).section


# --- Things every Faculty app does --------------------------------------------


def audit(teacher, action, target, section=None, subject=None, **changes):
    """Write to the shared audit log: which class and subject, never marks, reasons or remarks."""
    if section is not None:
        changes["section"] = [None, section.display_name]
    if subject is not None:
        changes["subject"] = [None, subject.name]
    record_audit(
        school=teacher.school, actor=teacher.user, action=action, target=target, changes=changes, ip=teacher.ip
    )


def stamp(moment):
    """School-local time for the browser: '2026-01-05T09:00'."""
    return timezone.localtime(moment).strftime("%Y-%m-%dT%H:%M") if moment else None


def plain(number):
    """Decimal('42.00') -> 42, Decimal('7.50') -> 7.5, None -> None."""
    if number is None:
        return None
    return int(number) if number == int(number) else float(number)


# JSON shapes. IDs are strings everywhere, because the browser also uses them in
# addresses, select boxes and object keys, which are always text.


def names(row):
    """Both names; the English one where the Burmese name is blank."""
    return {"en": row.name, "my": row.name_my or row.name}


def person(user):
    return {"en": user.full_name, "my": user.full_name}


def class_json(section):
    return {
        "id": str(section.pk),
        "name": {"en": section.display_name, "my": section.display_name_my},
        "room": section.room,
    }


def subject_json(subject):
    return {"id": str(subject.pk), "name": names(subject)}


def student_json(student):
    return {
        "id": str(student.pk),
        "code": student.admission_no,
        "name": {"en": student.full_name, "my": student.name_my or student.full_name},
    }
