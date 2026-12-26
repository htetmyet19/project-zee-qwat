"""
Run once on each computer: creates the ZeeQwat database and its own login in PostgreSQL and writes them to the
.env file in the project folder (made from .env.example if it is missing).
It asks for the password of the PostgreSQL administrator, uses it once and does not save it.
"""
import getpass
import os
import re
import secrets
import subprocess
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from psycopg import sql

HERE = Path(__file__).resolve().parent
ENV = HERE.parent / ".env"
NAME = "zeeqwat"


def missing(key):
    return os.getenv(key, "") in ("", "change-me")


def write_env(values):
    source = ENV if ENV.exists() else ENV.with_name(".env.example")
    text = source.read_text(encoding="utf-8")
    for key, value in values.items():
        line = f"{key}={value}"
        text, found = re.subn(rf"(?m)^{key}=.*$", line, text)
        if not found:
            text = text.rstrip("\n") + f"\n{line}\n"
    ENV.write_text(text.lstrip("\n"), encoding="utf-8")
    os.environ.update(values)


def main():
    load_dotenv(ENV)
    host, port = os.getenv("POSTGRES_HOST") or "127.0.0.1", os.getenv("POSTGRES_PORT") or "5432"
    if missing("DJANGO_SECRET_KEY"):
        write_env({"DJANGO_SECRET_KEY": secrets.token_urlsafe(50)})
    if missing("POSTGRES_DB") or missing("POSTGRES_PASSWORD"):
        for _ in range(3):
            password = getpass.getpass("Password of the PostgreSQL user 'postgres' (it stays hidden while you type): ")
            try:
                admin = psycopg.connect(host=host, port=port, user="postgres", password=password, dbname="postgres", autocommit=True)
                break
            except psycopg.OperationalError as error:
                print(f"PostgreSQL did not accept it: {str(error).strip()}\n")
        else:
            sys.exit("Nothing was changed.")
        own = secrets.token_urlsafe(24)
        with admin:
            owner = admin.execute("select pg_get_userbyid(datdba) from pg_database where datname = %s", [NAME]).fetchone()
            if owner and owner[0] != NAME:
                sys.exit(f"PostgreSQL already has another database called '{NAME}' (owner: {owner[0]}). Nothing was changed. Rename that database first.")
            known = admin.execute("select 1 from pg_roles where rolname = %s", [NAME]).fetchone()
            # CREATEDB lets the tests make their own temporary database.
            admin.execute(
                sql.SQL("{} role {} login createdb password {}").format(sql.SQL("alter" if known else "create"), sql.Identifier(NAME), sql.Literal(own))
            )
            if not owner:
                admin.execute(sql.SQL("create database {} owner {} encoding 'UTF8' template template0").format(sql.Identifier(NAME), sql.Identifier(NAME)))
        write_env({"POSTGRES_DB": NAME, "POSTGRES_USER": NAME, "POSTGRES_PASSWORD": own, "POSTGRES_HOST": host, "POSTGRES_PORT": port})
    subprocess.run([sys.executable, str(HERE / "manage.py"), "migrate", "-v", "0"], check=True)
    print("The PostgreSQL database is ready.")


if __name__ == "__main__":
    main()
