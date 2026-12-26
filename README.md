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

## Design

The team chose the **Padauk** theme (fresh greens with padauk-flower yellow). Tokens are in [`frontend/styles/theme.css`](frontend/styles/theme.css), and the rules are in [`docs/design/design-system.md`](docs/design/design-system.md).
