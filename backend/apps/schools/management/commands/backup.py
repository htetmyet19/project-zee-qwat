import datetime
import sys

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.schools import backup


class Command(BaseCommand):
    help = "Save the database and the private files in one zip, and prove that it can be restored."

    def handle(self, **options):
        folder = settings.BACKUP_DIR
        folder.mkdir(parents=True, exist_ok=True)
        # The daily job has no window, so what happened is also written to a file.
        try:
            file, rows = backup.create(folder, settings.BACKUP_KEEP)
        except BaseException as error:
            self.log(folder, f"FAILED: {error}")
            raise
        self.log(folder, f"OK: {file.name}, {rows} rows, {file.stat().st_size // 1024} KB")
        if sys.stdout:  # the daily job has none
            self.stdout.write(f"Saved and checked: {file} ({rows} rows)")

    def log(self, folder, text):
        with open(folder / "backup.log", "a", encoding="utf-8") as out:
            out.write(f"{datetime.datetime.now():%Y-%m-%d %H:%M} {text}\n")
