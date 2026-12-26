# ZeeQwat — Private School ERP

Capstone project: a school ERP for private schools in Myanmar, with five role-based portals in one shared application.

> **Status:** setting up the repository. No application code yet.

## Modules and owners

| Module | Owner | Branch | Frontend | Main backend apps |
|---|---|---|---|---|
| Admin (management) | Htet Myet | `dev/admin` | `frontend/app/admin` | `schools`, `accounts`, `admissions`, `students`, `faculty`, `academics`, `timetable`, `events`, `communication`, `reports`, `audit` |
| Faculty | Chan Nyein | `dev/faculty` | `frontend/app/faculty` | `attendance`, `assignments`, `examinations` |
| Students | Htun Lwin Oo | `dev/students` | `frontend/app/students` | reads published data from the apps above |
| Finance | Sai Leang Han | `dev/finance` | `frontend/app/finance` | `finance` |
| Parents | Aent Htoo Kae | `dev/parents` | `frontend/app/parents` | reads data for linked children |

The backend app split is a **proposal**: the team should confirm it before building. Git and repository control: Htet Myet.

## Preview the Students module (work in progress)

> The Students module is **not finished**. Most pages show labelled sample data; Leave & Requests uses the real database. See the [progress document](docs/modules/students/progress.md).

`dev/students` holds only the Students files, so it does not run by itself yet. These steps put them on top of `main` in a separate folder. Your own branch and files are not changed. Use Git Bash, from your clone of this repository.

**1. Create the preview folder**

```bash
git fetch origin
git worktree add --detach ../zeeqwat-students-preview origin/main
cd ../zeeqwat-students-preview
git checkout origin/dev/students -- backend/apps/student_portal backend/tests/student_portal frontend/app/students
```

**2. Switch the module on** (in this folder only; don't commit it)

```bash
sed -i 's/^    "apps.audit",/&\n    "apps.student_portal",/' backend/config/settings.py
sed -i 's#^    path("api/schema/"#    path("api/student/", include("apps.student_portal.urls")),\n&#' backend/config/urls.py
```

**3. Run it.** Follow "Run locally" in the preview folder's own `README.md` (that is the one from `main`): create `.env`, start the database, then the backend and the frontend. Use a separate database for the preview, because it adds a table. After `seed_demo`, also run this from `backend/`:

```bash
.venv/Scripts/python manage.py seed_student_demo
```

**4. Look around.** Open http://localhost:3000 and sign in as `student1@demo.zeeqwat.test` with the demo password from that README. Switch to Burmese in the account menu at the top right.

To run the Students tests: `.venv/Scripts/python -m pytest tests/student_portal` in `backend/`, and `npx vitest run app/students` in `frontend/`.

To remove the preview, stop the servers and run `git worktree remove --force ../zeeqwat-students-preview` from your own clone.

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
  styles/         theme.css: the shared Thanaka theme tokens
backend/
  config/         Django settings
  apps/           one Django app per business area
  tests/
infrastructure/   Docker and Nginx configuration
docs/             architecture, design system, module notes
```

## Contributing

Read **[CONTRIBUTING.md](CONTRIBUTING.md)** before your first commit. In short: each developer works on their own `dev/<module>` branch, nobody pushes to `main`, and work reaches `main` through a reviewed pull request every few days.

## Design

The team chose the **Thanaka** theme (warm cream and wood tones). Tokens are in [`frontend/styles/theme.css`](frontend/styles/theme.css), and the rules are in [`docs/design/design-system.md`](docs/design/design-system.md).
