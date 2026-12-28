# ZeeQwat — Private School ERP

Capstone project: a school ERP for private schools in Myanmar, with five role-based portals in one shared application.

> **Status:** the Admin module's shared foundation (Part 1: login with roles, school isolation, an audit log, demo data and the shared portal layout in the green **Padauk** theme), user management (Part 2: create, edit, activate, deactivate and reset users, one-time activation links, login history and the audit log page), academic setup (Part 3: academic years and terms, grades and sections, subjects and curriculum, teacher allocation, student records with dated enrolment and linked logins, and read helpers for the other modules), Finance oversight (Admin slice 4: approvals, money and Finance reports in the Admin portal), guardians and parent links (slice 5: guardian records, fee payer, siblings and the phone rule), faculty management (slice 6: staff records and daily staff attendance with month closing) and school settings (slice 7: the school profile, attendance mode and school days) are built. The Students and Parents portals are in progress, as are Finance and Faculty.

## Run locally

You need Node 20.9 or newer (the team uses Node 24), Python 3.14 (3.13 also works) and either Docker or a local PostgreSQL (17 or newer). Commands are for Git Bash on Windows; details and the macOS/Linux variants are in [`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md).

All configuration comes from one repo-root `.env`. Create it once with `cp .env.example .env` and set your own `DJANGO_SECRET_KEY` and `POSTGRES_PASSWORD`. Never commit `.env`. Keep `TRUST_X_FORWARDED_FOR=False` unless Django sits behind a proxy that overwrites `X-Forwarded-For` (see [`infrastructure/README.md`](infrastructure/README.md#production-proxy)); otherwise anyone can spoof their IP and get around the login lockout.

**1. Database.** From the repo root:

```bash
docker compose up -d db
```

PostgreSQL listens on port 5433. To use an existing local PostgreSQL instead, see [`backend/README.md`](backend/README.md#1-database).

**2. Backend.** From `backend/` (first time: create `.venv` and install `requirements-dev.txt` as in the backend README):

```bash
.venv/Scripts/python manage.py migrate
.venv/Scripts/python manage.py seed_demo
.venv/Scripts/python manage.py runserver 8000
```

**3. Frontend.** From `frontend/`, in a second terminal:

```bash
npm install
npm run dev
```

Open http://localhost:3000. The browser talks only to Next.js, which forwards `/api/*` to Django on port 8000.

**4. Demo logins.** Every account's password is `Demo-pass-2026` (local demo data only).

| Account | Lands on |
|---|---|
| `admin@demo.zeeqwat.test` (Demo Private School) | `/admin` |
| `finance@demo.zeeqwat.test` | `/finance` |
| `teacher1@demo.zeeqwat.test` (also `teacher2..4`) | `/faculty` |
| `student1@demo.zeeqwat.test` (also `student2..12`) | `/students` |
| `parent1@demo.zeeqwat.test` (also `parent2`) | `/parents` |
| `admin@north.zeeqwat.test` (North Demo School) | `/admin` |
| `super@zeeqwat.test` | Django admin, http://localhost:8000/django-admin/ |

**Tests.** Backend: `.venv/Scripts/python -m pytest` in `backend/`. Frontend: `npm test` (unit) and `npm run e2e` (Playwright, with both servers running) in `frontend/`.

## Modules and owners

| Module | Owner | Branch | Frontend | Main backend apps |
|---|---|---|---|---|
| Admin (management) | Htet Myet | `dev/admin` | `frontend/app/admin` | `schools`, `accounts`, `admissions`, `students`, `faculty`, `academics`, `timetable`, `events`, `communication`, `reports`, `audit` |
| Faculty | Chan Nyein | `dev/faculty` | `frontend/app/faculty` | `attendance`, `assignments`, `examinations` |
| Students | Htun Lwin Oo | `dev/students` | `frontend/app/students` | reads published data from the apps above |
| Finance | Sai Leang Han | `dev/finance` | `frontend/app/finance` | `finance` |
| Parents | Aent Htoo Kae | `dev/parents` | `frontend/app/parents` | reads data for linked children |

The backend app split is a **proposal**: the team should confirm it before building. Git and repository control: Htet Myet.

## Students module (work in progress)

> The Students module is **not finished**. Most pages show labelled sample data; Leave & Requests uses the real database. See the [progress document](docs/modules/students/progress.md).

1. Follow [Run locally](#run-locally). After `seed_demo`, also run this from `backend/`:

   ```bash
   .venv/Scripts/python manage.py seed_student_demo
   ```

2. Sign in as `student1@demo.zeeqwat.test`. Switch to Burmese in the account menu at the top right.

To run only the Students tests: `.venv/Scripts/python -m pytest tests/student_portal` in `backend/`, and `npx vitest run app/students` in `frontend/`.

## Faculty module

After `seed_demo`, also run `.venv/Scripts/python manage.py seed_faculty_demo` from `backend/`, then sign in as `teacher1@demo.zeeqwat.test`. What works and what is still open: [docs/faculty/phase-1.md](docs/faculty/phase-1.md).

## Technology

| Layer | Choice |
|---|---|
| Frontend | Next.js (React) + TypeScript, Tailwind CSS + shadcn/ui |
| Backend | Python + Django REST Framework |
| Database | PostgreSQL (Django ORM) |
| Auth | Django Auth + role-based access control |
| Deployment | Docker + Nginx |
| Testing | Pytest, Playwright, Postman |

## Repository layout

```
frontend/
  app/            login, admin, finance, faculty, students, parents
  components/     shared UI (Sidebar, Header, DataTable, StatCard, ...)
  styles/         theme.css: the shared Padauk theme tokens
backend/
  config/         Django settings
  apps/           one Django app per business area
  tests/
infrastructure/   Docker and Nginx configuration
docs/             architecture, design system, module notes
```

## Contributing

Read **[CONTRIBUTING.md](CONTRIBUTING.md)** before your first commit. In short: each developer works on their own `dev/<module>` branch, nobody pushes to `main`, and work reaches `main` through a reviewed pull request every few days.

**New team members:** read **[docs/team-guide.md](docs/team-guide.md)** first. It covers the stack, folder layout, Padauk theme, shared layout, languages, security rules and Git workflow, and ends with an AI prompt to paste into your assistant.

## Design

The team chose the **Padauk** theme (fresh greens with padauk-flower yellow). It replaces the earlier Thanaka theme. Tokens are in [`frontend/styles/theme.css`](frontend/styles/theme.css), and the rules are in [`docs/design/design-system.md`](docs/design/design-system.md).
