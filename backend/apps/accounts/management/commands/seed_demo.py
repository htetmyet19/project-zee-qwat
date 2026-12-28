"""Seed the development database with demo schools, one account per role and
academic demo data (see ``_demo_academics``).

Safe to run repeatedly: schools are matched by code, users by email and academic
rows by their natural keys, so a second run updates the same rows (and resets
passwords) instead of creating duplicates. Refuses to run unless DEBUG is on.

The schools and accounts (with their passwords) are refreshed in their own
transaction first, so a failure in the academic data can't undo a password reset.

The third school, "E2E Test School" (``e2e``), is for the Playwright suite, so
e2e runs never change Demo Private School.
"""

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction

from apps.accounts.models import Role, User
from apps.schools.models import School

from ._demo_academics import SUMMARY, seed_academics
from ._demo_guardians import seed_guardians
from ._demo_settings import seed_settings
from ._demo_staff import seed_staff

DEMO_PASSWORD = "Demo-pass-2026"

TEACHER_NAMES = ["Daw Hnin Wai", "U Min Thu", "Daw Ei Phyu", "U Zaw Lin"]
STUDENT_NAMES = [
    "Aung Myat",
    "Su Myat Noe",
    "Htet Arkar",
    "May Thu",
    "Kaung Khant",
    "Hsu Lae",
    "Ye Yint",
    "Nandar Hlaing",
    "Pyae Sone",
    "Thiri Aung",
    "Wai Yan",
    "Phoo Pwint",
]
PARENT_NAMES = ["U Tun Tun", "Daw Mya Mya"]


class Command(BaseCommand):
    help = "Create or refresh demo schools and accounts (development only)."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_demo only runs with DEBUG=True (development databases).")

        # Hash once: one hash per account would make every run (and test) slow.
        password_hash = make_password(DEMO_PASSWORD)

        # Accounts and passwords first, in their own transaction: they must survive
        # a failure in the academic data below.
        with transaction.atomic():
            demo = self._school("demo", "Demo Private School")
            north = self._school("north", "North Demo School")
            e2e = self._school("e2e", "E2E Test School")

            accounts = [
                ("admin@demo.zeeqwat.test", "Daw Thandar Win", Role.SCHOOL_ADMIN, demo),
                ("finance@demo.zeeqwat.test", "U Kyaw Zin", Role.FINANCE, demo),
            ]
            accounts += [
                (f"teacher{i}@demo.zeeqwat.test", name, Role.FACULTY, demo)
                for i, name in enumerate(TEACHER_NAMES, start=1)
            ]
            accounts += [
                (f"student{i}@demo.zeeqwat.test", name, Role.STUDENT, demo)
                for i, name in enumerate(STUDENT_NAMES, start=1)
            ]
            accounts += [
                (f"parent{i}@demo.zeeqwat.test", name, Role.PARENT, demo)
                for i, name in enumerate(PARENT_NAMES, start=1)
            ]
            accounts += [
                ("admin@north.zeeqwat.test", "Daw Nwe Nwe", Role.SCHOOL_ADMIN, north),
                ("admin@e2e.zeeqwat.test", "E2E Admin", Role.SCHOOL_ADMIN, e2e),
                ("teacher@e2e.zeeqwat.test", "E2E Teacher", Role.FACULTY, e2e),
                ("student@e2e.zeeqwat.test", "E2E Student", Role.STUDENT, e2e),
                ("parent@e2e.zeeqwat.test", "E2E Parent", Role.PARENT, e2e),
                ("super@zeeqwat.test", "Super Admin", Role.SUPER_ADMIN, None),
            ]

            users = {}
            for email, full_name, role, school in accounts:
                is_super = role == Role.SUPER_ADMIN
                users[email], _ = User.objects.update_or_create(
                    email=email,
                    defaults={
                        "full_name": full_name,
                        "role": role,
                        "school": school,
                        "password": password_hash,
                        "is_active": True,
                        "is_staff": is_super,
                        "is_superuser": is_super,
                    },
                )

            teachers = [
                users[f"teacher{i}@demo.zeeqwat.test"] for i in range(1, len(TEACHER_NAMES) + 1)
            ]
            student_users = [
                users[f"student{i}@demo.zeeqwat.test"] for i in range(1, len(STUDENT_NAMES) + 1)
            ]

        seed_settings(demo, north, e2e)

        try:
            with transaction.atomic():
                seed_academics(demo, north, e2e, teachers, student_users)
                seed_guardians(
                    demo,
                    north,
                    [users["parent1@demo.zeeqwat.test"], users["parent2@demo.zeeqwat.test"]],
                )
        except IntegrityError as exc:
            raise CommandError(
                "The demo accounts and passwords were refreshed, but the academic and guardian "
                f"demo data could not be: {exc}"
            ) from exc
        seed_staff(demo, north, stdout=self.stdout)

        self.stdout.write(self.style.SUCCESS(f"Seeded {len(accounts)} demo accounts in 3 schools."))
        self.stdout.write(SUMMARY)
        self.stdout.write(f"Password for every account: {DEMO_PASSWORD}")
        for email, full_name, role, school in accounts:
            where = school.code if school else "-"
            self.stdout.write(f"  {email:<30} {role.value:<13} {where:<6} {full_name}")

    @staticmethod
    def _school(code, name):
        school, _ = School.objects.update_or_create(
            code=code, defaults={"name": name, "is_active": True}
        )
        return school
