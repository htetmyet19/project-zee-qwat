# Backend

Django REST Framework + PostgreSQL.

- `config/`: Django settings and URLs
- `apps/`: one Django app per business area (`schools`, `accounts`, `audit` so far; see the table in the root README)
- `tests/`: pytest tests

Every school-owned table needs a `school_id`, and every query must filter by the current school (tenant isolation).

## Python version

Python 3.14.6 with Django 5.2.x (all dependencies install and import on 3.14; 3.13 is the fallback).

## Setup

All configuration comes from the single repo-root `.env`. Copy the template once and fill in your own values (never commit `.env`):

```bash
cp .env.example .env        # run from the repo root
```

Commands below are for Windows (Git Bash; PowerShell works the same with `.venv\Scripts\python`). On macOS/Linux use `.venv/bin/python`.

### 1. Database

Pick **one** of the two options.

**a) Docker (default).** From the repo root:

```bash
docker compose up -d db
```

PostgreSQL 17 listens on host port **5433**, which matches `POSTGRES_PORT=5433` in `.env.example`. The container creates the database and user from `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD`.

**b) An existing local PostgreSQL (no Docker).** Set `POSTGRES_PORT` in `.env` to the port your server uses (usually `5432`), then create the role and database once:

```bash
psql -U postgres -c "CREATE ROLE zeeqwat LOGIN PASSWORD '<your-db-password>' CREATEDB;"
psql -U postgres -c "CREATE DATABASE zeeqwat OWNER zeeqwat;"
```

Use the same password as `POSTGRES_PASSWORD` in `.env`. `CREATEDB` is required because pytest creates (and drops) its own `test_zeeqwat` database.

On Windows the PostgreSQL installer does **not** put `psql` on `PATH`, so `psql` above gives "command not found". Either call it by its full path, changing `17` to your version (the folder name under `C:\Program Files\PostgreSQL`):

```bash
# Git Bash
"C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -c "CREATE ROLE zeeqwat LOGIN PASSWORD '<your-db-password>' CREATEDB;"
"C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -c "CREATE DATABASE zeeqwat OWNER zeeqwat;"
```

```powershell
# PowerShell: the same, with & in front
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -c "CREATE ROLE zeeqwat LOGIN PASSWORD '<your-db-password>' CREATEDB;"
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -c "CREATE DATABASE zeeqwat OWNER zeeqwat;"
```

or add `C:\Program Files\PostgreSQL\17\bin` to your user `PATH` (Start → "Edit environment variables for your account" → `Path` → New), open a new terminal and use the plain `psql` commands. You can also run the two SQL statements in pgAdmin's Query Tool, connected as `postgres`.

### 2. Python environment and app

From `backend/`:

```bash
py -3.14 -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
.venv/Scripts/python manage.py migrate
.venv/Scripts/python manage.py seed_demo
.venv/Scripts/python manage.py runserver 8000
```

- API: `http://localhost:8000/api/`
- API docs (Swagger UI): `http://localhost:8000/api/docs/` (OpenAPI schema at `/api/schema/`)
- Django admin (super admin only): `http://localhost:8000/django-admin/`

## Demo data

`manage.py seed_demo` creates (or refreshes) demo data. It is safe to run again: schools are matched by code and users by email, and passwords are reset. It refuses to run unless `DJANGO_DEBUG=True`.

Every account's password is `Demo-pass-2026`.

| School | Accounts |
|---|---|
| Demo Private School (`demo`) | `admin@demo.zeeqwat.test` (school admin), `finance@demo.zeeqwat.test`, `teacher1..4@demo.zeeqwat.test`, `student1..12@demo.zeeqwat.test`, `parent1..2@demo.zeeqwat.test` |
| North Demo School (`north`) | `admin@north.zeeqwat.test` (school admin) |
| none | `super@zeeqwat.test` (super admin, Django admin only) |

The command prints the full list of logins when it finishes.

## Tests

From `backend/`, with the database running:

```bash
.venv/Scripts/python -m pytest            # whole suite
.venv/Scripts/python -m pytest tests/test_seed_demo.py -v   # one file
```
