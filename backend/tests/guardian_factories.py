"""Guardian test data. Factories write straight to the database and skip the API's checks.

``link_guardian`` takes ``school`` from the student.
"""

from apps.students.models import Guardian, GuardianLink


def make_guardian(school, full_name="Daw Mya Mya", phone="09123456789", name_my="", email="", user=None):
    return Guardian.objects.create(
        school=school, full_name=full_name, name_my=name_my, phone=phone, email=email, user=user,
    )


def link_guardian(student, guardian, relation="mother", pays_fees=False, teachers_may_contact=False):
    return GuardianLink.objects.create(
        school=student.school, student=student, guardian=guardian, relation=relation,
        pays_fees=pays_fees, teachers_may_contact=teachers_may_contact,
    )
