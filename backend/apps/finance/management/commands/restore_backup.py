from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.finance import backup


class Command(BaseCommand):
    help = "Put a backup into a new database and a new folder. The present data is not touched."

    def add_arguments(self, parser):
        parser.add_argument("file", type=Path)
        parser.add_argument("--name", default="zeeqwat_restored", help="name of the new database")

    def handle(self, file, name, **options):
        if not file.is_file():
            raise CommandError("This file does not exist.")
        target = settings.BASE_DIR / f"restored-{name}"
        if target.exists():
            raise CommandError(f"{target} already exists. Choose another name.")
        rows = backup.restore(file, name, target)
        self.stdout.write(
            f"{rows} rows are in the new database {name}. To use it: stop the server, set POSTGRES_DB={name} in .env, "
            f"copy the files from {target / 'media'} to {settings.MEDIA_ROOT}, and start the server."
        )
