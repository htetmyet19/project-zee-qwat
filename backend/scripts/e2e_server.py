"""Django for the browser tests, on a throwaway database that is rebuilt on every start.

Started by frontend/playwright.faculty.config.ts. It uses its own database
(POSTGRES_DB must end in "_e2e"), so the demo data you work with is never touched.
"""

import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)
os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"

import django  # noqa: E402

django.setup()

import psycopg  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.db import connection  # noqa: E402
from psycopg import sql  # noqa: E402

name = connection.settings_dict["NAME"]
if not name.endswith("_e2e"):
    sys.exit(f"Refusing to rebuild {name!r}: POSTGRES_DB must end in _e2e.")

options = connection.get_connection_params()
admin = {key: options[key] for key in ("user", "password", "host", "port") if key in options}
with psycopg.connect(dbname="postgres", autocommit=True, **admin) as server:
    server.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(name)))
    server.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))

call_command("migrate", verbosity=0)
call_command("seed_demo", verbosity=0)
call_command("seed_faculty_demo", verbosity=0)
call_command("runserver", sys.argv[1], use_reloader=False)
