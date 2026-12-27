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

`manage.py seed_demo` creates (or refreshes) demo data: 25 accounts in 3 schools, plus academic setup and student records. It is safe to run again: schools are matched by code, users by email and academic rows by their natural keys (a year by name, a section by year + grade + name, a student by admission number, and so on), and passwords are reset. It refuses to run unless `DJANGO_DEBUG=True`.

A re-seed resets the demo school's seeded academic rows (names, codes, sections, roll numbers and login links) to the seed values, even after you edited them in the Admin pages; rows you added are kept, but lose a seeded code, roll number or login they were holding. Accounts and passwords are refreshed first, in their own transaction, so they are reset even if the academic part fails.

Every account's password is `Demo-pass-2026`.

| School | Accounts |
|---|---|
| Demo Private School (`demo`) | `admin@demo.zeeqwat.test` (school admin), `finance@demo.zeeqwat.test`, `teacher1..4@demo.zeeqwat.test`, `student1..12@demo.zeeqwat.test`, `parent1..2@demo.zeeqwat.test` |
| North Demo School (`north`) | `admin@north.zeeqwat.test` (school admin) |
| E2E Test School (`e2e`) | `admin@e2e.zeeqwat.test` (school admin), `teacher@e2e.zeeqwat.test` (faculty), `student@e2e.zeeqwat.test` (student). Used by the Playwright suite only, so e2e runs never change the demo school. |
| none | `super@zeeqwat.test` (super admin, Django admin only) |

Academic data:

| School | What is seeded |
|---|---|
| `demo` | Years 2025–2026 and 2026–2027 (current); three terms in 2026–2027; KG and Grade 1–5, each with sections A and B in 2026–2027 (12 sections, each with a class teacher and a room); 8 subjects; the curriculum (KG 5 subjects, Grades 1–5 all 8) with a teacher for every subject in every section (90 assignments); 20 students `DPS-0001`…`DPS-0020`, the first 12 linked to `student1..12`, all enrolled (`DPS-0020` joins on 2026-11-02). Grades, subjects and terms have Burmese names. |
| `north` | 2026–2027 (current), Grade 1 section A, Myanmar and English in the curriculum, 2 enrolled students. |
| `e2e` | 2026–2027 (current) only. |

Running the command again makes 2026–2027 the current year in each of these schools and resets the seeded students' enrolments (no leaving date). Rows you added yourself are kept.

The command prints a summary and the full list of logins when it finishes.

### Bulk demo accounts

`manage.py seed_bulk` is an opt-in extra for trying the app with volume: run it after `seed_demo` (otherwise it stops with "Run `python manage.py seed_demo` first."). It adds 250 accounts to Demo Private School, 50 for each role: `bulk-admin-001@demo.zeeqwat.test` … `bulk-admin-050@demo.zeeqwat.test`, and the same pattern with `bulk-finance-`, `bulk-teacher-`, `bulk-student-` and `bulk-parent-`, all with the password `Demo-pass-2026` (finance accounts are clerks; teachers and parents are accounts only). Each bulk student login also gets a student record `BULK-0001` … `BULK-0050` with a Burmese name, enrolled across the current year's sections without a roll number. It is safe to run again and, like `seed_demo`, needs `DJANGO_DEBUG=True`. `manage.py seed_bulk --remove` deletes the bulk enrolments, students and accounts and leaves the `seed_demo` data alone; an account something still points at (for example a class teacher you assigned) is deactivated instead, and the command says how many.

Don't run `seed_bulk` on the database the e2e tests use: the e2e expects the `seed_demo` counts (dashboard numbers and user lists), and the bulk accounts change them.

## Tests

From `backend/`, with the database running:

```bash
.venv/Scripts/python -m pytest            # whole suite
.venv/Scripts/python -m pytest tests/test_seed_demo.py -v   # one file
```
