from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.management.commands.seed_demo import DEMO_PASSWORD
from apps.accounts.models import User
from apps.integration import demo
from apps.integration.models import SchoolPolicy


class Command(BaseCommand):
    help = "Add fictional Faculty data to the shared demo schools (development only)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset", action="store_true", help="delete the Faculty demo data and load it again"
        )

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_faculty_demo only runs with DEBUG=True (development databases).")
        if not User.objects.filter(email="teacher4@demo.zeeqwat.test").exists():
            call_command("seed_demo", stdout=self.stdout)
        if SchoolPolicy.objects.filter(school__code="demo").exists():
            if not options["reset"]:
                self.stdout.write("Already loaded. Use --reset to start again (your demo work is deleted).")
                return
            demo.clear()
        demo.build()
        self.stdout.write(self.style.SUCCESS("Loaded Faculty demo data."))
        self.stdout.write(f"Password for every account: {DEMO_PASSWORD}")
        self.stdout.write("  teacher1@demo.zeeqwat.test   main demo teacher (attendance once a day)")
        self.stdout.write("  teacher2@demo.zeeqwat.test   second teacher, other classes")
        self.stdout.write("  teacher3@demo.zeeqwat.test   left the school: access is refused")
        self.stdout.write("  teacher1@north.zeeqwat.test  other school (attendance every period)")
