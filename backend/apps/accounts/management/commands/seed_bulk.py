"""Add 50 demo accounts per school role to Demo Private School, plus 50 enrolled
student records (opt-in volume data; run after ``seed_demo``).

Creates ``bulk-admin-001@demo.zeeqwat.test`` … ``-050`` and the same for
``bulk-finance-``, ``bulk-teacher-``, ``bulk-student-`` and ``bulk-parent-``, all
with ``seed_demo``'s password. Each ``bulk-student-NNN`` login gets a student
record ``BULK-00NN``, enrolled round-robin across the current year's sections with
no roll number, so it never clashes with the seeded roll numbers. Bulk finance
accounts get no ``FinanceMember`` (clerks, Finance's default).

Safe to run again: users are matched by email, students by (school, admission
number) and enrolments by (student, year), all in one transaction. Refuses to run
unless DEBUG is on, like ``seed_demo``.

``--remove`` deletes the bulk enrolments, guardian links (the guardians stay),
students and accounts. An account that
something still points at through a protected foreign key (for example a class
teacher or a finance entry it created) is deactivated instead, and counted.
"""

from datetime import date

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction

from apps.academics.models import Section
from apps.academics.selectors import current_academic_year
from apps.accounts.models import Role, User
from apps.schools.models import School
from apps.students.models import Enrollment, Gender, GuardianLink, Student

from .seed_demo import DEMO_PASSWORD

BULK_DOMAIN = "demo.zeeqwat.test"
PER_ROLE = 50
ROLE_PREFIXES = {
    Role.SCHOOL_ADMIN: "bulk-admin-",
    Role.FINANCE: "bulk-finance-",
    Role.FACULTY: "bulk-teacher-",
    Role.STUDENT: "bulk-student-",
    Role.PARENT: "bulk-parent-",
}
ADMISSION_PREFIX = "BULK-"
SCHOOL_CODE = "demo"
PREREQUISITE_ERROR = "Run `python manage.py seed_demo` first."

M, F = Gender.MALE, Gender.FEMALE

# (English spelling, Burmese spelling, gender), alternating male and female.
# Every Burmese name below is marked for review by a native speaker.
NAMES = [
    ("Zaw Min Htet", "ဇော်မင်းထက်", M),
    ("Hnin Ei Phyu", "နှင်းအိဖြူ", F),
    ("Kyaw Zin Thant", "ကျော်ဇင်သန့်", M),
    ("Su Su Hlaing", "စုစုလှိုင်", F),
    ("Hein Htet Aung", "ဟိန်းထက်အောင်", M),
    ("May Thandar", "မေသန္တာ", F),
    ("Myat Min Khant", "မြတ်မင်းခန့်", M),
    ("Ei Mon Kyaw", "အိမွန်ကျော်", F),
    ("Phyo Wai Yan", "ဖြိုးဝေယံ", M),
    ("Thiri Hnin", "သီရိနှင်း", F),
    ("Sithu Aung", "စည်သူအောင်", M),
    ("Khin Nwe Aye", "ခင်နွယ်အေး", F),
    ("Thura Naing", "သူရနိုင်", M),
    ("Shwe Yi Mon", "ရွှေရည်မွန်", F),
    ("Nay Myo Win", "နေမျိုးဝင်း", M),
    ("Nandar Aye", "နန္ဒာအေး", F),
    ("Ko Ko Lin", "ကိုကိုလင်း", M),
    ("Hsu Myat Thin", "ဆုမြတ်သင်း", F),
    ("Tun Tun Oo", "ထွန်းထွန်းဦး", M),
    ("Cho Zin Mar", "ချိုဇင်မာ", F),
    ("Aung Kaung Myat", "အောင်ကောင်းမြတ်", M),
    ("Thazin Moe", "သဇင်မိုး", F),
    ("Ye Htet Naing", "ရဲထက်နိုင်", M),
    ("Nilar Win", "နီလာဝင်း", F),
    ("Htet Myat Paing", "ထက်မြတ်ပိုင်", M),
    ("Yu Wint Phyo", "ယုဝင့်ဖြိုး", F),
    ("Moe Kyaw Thu", "မိုးကျော်သူ", M),
    ("Khin Hla Myint", "ခင်လှမြင့်", F),
    ("Min Thant Zin", "မင်းသန့်ဇင်", M),
    ("Yadanar Htwe", "ရတနာထွေး", F),
    ("Kaung Htet Zaw", "ကောင်းထက်ဇော်", M),
    ("Chit Su Wai", "ချစ်စုဝေ", F),
    ("Arkar Min", "အာကာမင်း", M),
    ("Phoo Ei Khaing", "ဖူးအိခိုင်", F),
    ("Thant Zin Oo", "သန့်ဇင်ဦး", M),
    ("Su Lae Yi", "စုလဲ့ရည်", F),
    ("Wai Yan Phyo", "ဝေယံဖြိုး", M),
    ("May Zin Moe", "မေဇင်မိုး", F),
    ("Hlaing Min Tun", "လှိုင်မင်းထွန်း", M),
    ("Thin Thin Aye", "သင်းသင်းအေး", F),
    ("Zin Ko Ko", "ဇင်ကိုကို", M),
    ("Ei Thandar Win", "အိသန္တာဝင်း", F),
    ("Pyae Phyo Aung", "ပြည့်ဖြိုးအောင်", M),
    ("Nwe Ni Hlaing", "နွယ်နီလှိုင်", F),
    ("Myo Min Thu", "မျိုးမင်းသူ", M),
    ("Zar Chi Lin", "ဇာခြည်လင်း", F),
    ("Bo Bo Naing", "ဘိုဘိုနိုင်", M),
    ("Myat Noe Khaing", "မြတ်နိုးခိုင်", F),
    ("Lin Htet Kyaw", "လင်းထက်ကျော်", M),
    ("Pwint Phyu Mon", "ပွင့်ဖြူမွန်", F),
]

ADULT_TITLE = {M: "U", F: "Daw"}


def bulk_email(role, number):
    return f"{ROLE_PREFIXES[role]}{number:03d}@{BULK_DOMAIN}"


def _name(role_index, i):
    """The (English, Burmese, gender) name for account ``i`` (0-based) of a role.

    Each role starts at a different place in ``NAMES``, so ``bulk-admin-001`` and
    ``bulk-teacher-001`` aren't namesakes. The caller adds "U" or "Daw" for adults.
    """
    return NAMES[(i + 10 * role_index) % len(NAMES)]


def _bulk_users():
    return User.objects.filter(email__startswith="bulk-", email__endswith=f"@{BULK_DOMAIN}")


class Command(BaseCommand):
    help = "Add (or with --remove, delete) 50 demo accounts per role in Demo Private School."

    def add_arguments(self, parser):
        parser.add_argument(
            "--remove",
            action="store_true",
            help="Delete the bulk accounts, students and enrolments instead.",
        )

    def handle(self, *args, **options):
        if options["remove"]:
            self._remove()
        else:
            self._seed()

    def _seed(self):
        if not settings.DEBUG:
            raise CommandError("seed_bulk only runs with DEBUG=True (development databases).")

        school = School.objects.filter(code=SCHOOL_CODE).first()
        year = current_academic_year(school) if school else None
        sections = (
            list(
                Section.objects.filter(school=school, academic_year=year)
                .select_related("grade")
                .order_by("grade__order", "grade__name", "name", "id")
            )
            if year
            else []
        )
        if not sections:
            raise CommandError(PREREQUISITE_ERROR)

        # Hash once: 250 PBKDF2 hashes would take minutes.
        password_hash = make_password(DEMO_PASSWORD)

        with transaction.atomic():
            student_users = []
            for role_index, role in enumerate(ROLE_PREFIXES):
                for i in range(PER_ROLE):
                    english, _, gender = _name(role_index, i)
                    title = "" if role == Role.STUDENT else f"{ADULT_TITLE[gender]} "
                    user, _ = User.objects.update_or_create(
                        email=bulk_email(role, i + 1),
                        defaults={
                            "full_name": title + english,
                            "role": role,
                            "school": school,
                            "password": password_hash,
                            "is_active": True,
                            "is_staff": False,
                            "is_superuser": False,
                        },
                    )
                    if role == Role.STUDENT:
                        student_users.append((user, role_index))

            for i, (user, role_index) in enumerate(student_users):
                _, burmese, gender = _name(role_index, i)
                section = sections[i % len(sections)]
                admission_no = f"{ADMISSION_PREFIX}{i + 1:04d}"
                # The login may have been relinked to another record: free it first.
                Student.objects.filter(user=user).exclude(
                    school=school, admission_no=admission_no
                ).update(user=None)
                student, _ = Student.objects.update_or_create(
                    school=school,
                    admission_no=admission_no,
                    defaults={
                        "full_name": user.full_name,
                        "name_my": burmese,
                        "gender": gender,
                        "date_of_birth": date(2021 - section.grade.order, i % 12 + 1, i % 28 + 1),
                        "is_active": True,
                        "user": user,
                    },
                )
                Enrollment.objects.update_or_create(
                    student=student,
                    academic_year=year,
                    defaults={
                        "school": school,
                        "section": section,
                        "roll_no": None,
                        "start_date": year.start_date,
                        "end_date": None,
                    },
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Bulk demo data: {PER_ROLE * len(ROLE_PREFIXES)} accounts ({PER_ROLE} per role) "
                f"and {len(student_users)} enrolled students in {school.name}."
            )
        )

    def _remove(self):
        with transaction.atomic():
            students = Student.objects.filter(
                school__code=SCHOOL_CODE, admission_no__startswith=ADMISSION_PREFIX
            )
            Enrollment.objects.filter(student__in=students).delete()
            GuardianLink.objects.filter(student__in=students).delete()
            student_count = students.count()
            students.delete()

            users = _bulk_users()
            total = users.count()
            kept = 0
            try:
                with transaction.atomic():
                    users.delete()
            except IntegrityError:  # includes ProtectedError and RestrictedError
                # Something still points at some of them: delete one by one and
                # deactivate the ones that can't go.
                for user in list(users):
                    try:
                        with transaction.atomic():
                            user.delete()
                    except IntegrityError:
                        User.objects.filter(pk=user.pk).update(is_active=False)
                        kept += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Removed {total - kept} bulk accounts and {student_count} bulk students; "
                f"deactivated {kept} that are still referenced."
            )
        )
