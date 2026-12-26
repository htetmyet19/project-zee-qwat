"""Backups: one zip file with the whole database and every private file (pictures of bills, transfer slips)."""
import datetime
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

import psycopg
from django.conf import settings
from django.core.management.base import CommandError
from psycopg import sql

PREFIX = "zeeqwat-"


def program(name):
    """pg_dump and pg_restore come with PostgreSQL but are often not on the PATH in Windows."""
    if os.getenv("PG_BIN"):
        return str(Path(os.environ["PG_BIN"]) / name)
    installed = sorted(Path("C:/Program Files/PostgreSQL").glob(f"*/bin/{name}.exe"), key=lambda p: int(p.parts[-3]) if p.parts[-3].isdigit() else 0)
    found = str(installed[-1]) if installed else shutil.which(name)
    if not found:
        raise CommandError(f"{name} was not found. Set PG_BIN in .env to the bin folder of PostgreSQL.")
    return found


def run(name, *arguments, database):
    db = settings.DATABASES["default"]
    result = subprocess.run(
        [program(name), "-w", "-h", db["HOST"], "-p", str(db["PORT"]), "-U", db["USER"], "-d", database, *arguments],
        env={**os.environ, "PGPASSWORD": db["PASSWORD"]}, capture_output=True, text=True, errors="replace",
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if result.returncode:
        raise CommandError(f"{name} failed: {result.stderr.strip()[:1000]}")


def connect(database):
    db = settings.DATABASES["default"]
    return psycopg.connect(host=db["HOST"], port=db["PORT"], user=db["USER"], password=db["PASSWORD"], dbname=database, autocommit=True)


def create(folder, keep):
    """Writes a new backup, restores it once to prove that it works, and then removes the oldest ones."""
    folder.mkdir(parents=True, exist_ok=True)
    final = folder / f"{PREFIX}{datetime.datetime.now():%Y-%m-%d-%H%M%S}.zip"
    part = final.with_suffix(".part")
    try:
        with tempfile.TemporaryDirectory() as temporary:
            dump = Path(temporary) / "database.dump"
            run("pg_dump", "-Fc", "--no-owner", "--no-privileges", "-f", str(dump), database=settings.DATABASES["default"]["NAME"])
            with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED) as out:
                out.write(dump, "database.dump")
                # Copied after the database, so every file the database names is included.
                media = Path(settings.MEDIA_ROOT)
                for path in sorted(media.rglob("*")) if media.exists() else []:
                    if path.is_file():
                        out.write(path, Path("media") / path.relative_to(media))
        rows = check(part)
        part.replace(final)
    finally:
        part.unlink(missing_ok=True)
    for old in sorted(folder.glob(f"{PREFIX}*.zip"))[:-keep]:
        old.unlink()
    return final, rows


def restore(file, database, media=None):
    """Puts a backup into a new database. It never touches one that exists. Returns the number of rows."""
    with tempfile.TemporaryDirectory() as temporary, zipfile.ZipFile(file) as source:
        if source.testzip():
            raise CommandError("The backup file is damaged.")
        source.extract("database.dump", temporary)
        with connect("postgres") as admin:
            if admin.execute("select 1 from pg_database where datname = %s", [database]).fetchone():
                raise CommandError(f"A database called {database} already exists. Choose another name.")
            admin.execute(sql.SQL("create database {} encoding 'UTF8' template template0").format(sql.Identifier(database)))
        try:
            run("pg_restore", "--no-owner", "--no-privileges", "--exit-on-error", "--single-transaction", str(Path(temporary) / "database.dump"), database=database)
            with connect(database) as new:
                tables = [t for (t,) in new.execute("select tablename from pg_tables where schemaname = 'public'")]
                rows = sum(new.execute(sql.SQL("select count(*) from {}").format(sql.Identifier(t))).fetchone()[0] for t in tables)
            if not tables:
                raise CommandError("The backup has no tables.")
            if media:
                for name in source.namelist():
                    if name.startswith("media/"):
                        source.extract(name, media)
        except BaseException:
            drop(database)
            raise
    return rows


def drop(database):
    with connect("postgres") as admin:
        admin.execute(sql.SQL("drop database if exists {} with (force)").format(sql.Identifier(database)))


def check(file):
    name = f"zeeqwat_check_{os.getpid()}"
    rows = restore(file, name)
    drop(name)
    return rows
