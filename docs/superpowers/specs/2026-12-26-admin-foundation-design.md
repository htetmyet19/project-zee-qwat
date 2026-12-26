# Admin module, slice 1: foundation + User Management

**Owner:** Htet Myet (Admin module, Git lead) · **Branch:** `dev/admin` · **Status:** approved 2026-12-26

## Why

ZeeQwat has no application code yet. Admin owns the data every other portal depends on: schools, user accounts and roles. So the first Admin work is also the **foundation the whole team builds on**. Slice 1 has to:

1. give teammates a working base (login, roles, school isolation, shared layout, Thanaka theme) as early as possible, and
2. show visible Admin progress for the 30 Dec 2026 milestone.

## Goals

- **One login for everyone.** After signing in, each person lands in the portal for their role: Admin, Faculty, Students, Finance or Parents.
- **Admin layout:**
  - a sidebar listing all 13 Admin components; unbuilt ones show "Coming soon"
  - a header
  - a dashboard with total students, total teachers and total staff
- **User Management (Admin component 1.1):**
  - a searchable, filterable table of the school's users
  - create a user (name, email, phone, role)
  - edit user details and change their role
  - activate and deactivate accounts
  - reset a password by issuing a new activation link
  - view login history
  - view the audit log of user changes
- **Rules from day one:**
  - every school-owned record belongs to one school, and users only ever see their own school's data
  - roles decide what each person can open
  - every change to a user is recorded in an audit log
  - Burmese/English support is built in from the start (English text only for now)

## Non-goals (later slices)

- Other Admin components: Admissions, Student and Faculty records, Academics, Attendance, Timetable, Exams, Finance oversight, Communication, Reports, Settings UI, Events.
- A fine-grained permission editor. Slice 1 uses fixed roles.
- Real email delivery. In development, emails print to the server console.
- Admin multi-factor login, school branches, Burmese translations, deployment, Excel import/export.

## Anti-goals (a failure even if it "works")

- Any data visible across schools.
- Admins seeing or choosing a user's password.
- Portals styled differently, or colours hard-coded instead of using `frontend/styles/theme.css`.
- A user model so tied to Admin that teammates have to rework it for Faculty, Students, Finance or Parents.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. Foundation + User Management slice** | Real, reusable code that unblocks teammates and shows working features. Covers only 1 of the 13 Admin components by 30 Dec. | **Chosen** |
| B. Clickable frontend demo of all 13 components with fake data | Impressive quickly, but thrown away later, and teammates still have no login or data to build on. | Rejected |
| C. Design documents only first (ER diagram, API contracts) | The tech doc's suggested order, but nothing runs by 30 Dec. | Rejected for now; the models and API below act as the first contract. |

## Users and roles

| Role | Belongs to a school? | Lands on | Slice 1 access |
|---|---|---|---|
| `super_admin` (ZeeQwat team) | No | Django admin site | Creates schools and their first school admin |
| `school_admin` | Yes | `/admin` | Admin portal, User Management |
| `finance` | Yes | `/finance` | Placeholder page |
| `faculty` | Yes | `/faculty` | Placeholder page |
| `student` | Yes | `/students` | Placeholder page |
| `parent` | Yes | `/parents` | Placeholder page |

The placeholder pages are only there so login can send people somewhere. Each module owner replaces their own.

Dashboard counts in slice 1 come from active users by role: **students** = `student`, **teachers** = `faculty`, **staff** = `school_admin` + `finance`. Later slices switch to the student and faculty records.

## Key flows

**Create a user**
1. The admin fills in name, email, phone (optional), role and preferred language.
2. The account is created **with no usable password** (status **Pending**). It's technically active, but nobody can log in until a password is set. Only deactivation makes an account inactive, so deactivating always cancels outstanding links.
3. A one-time activation link is generated and "sent" (printed to the console in development). It is also shown once to the admin so they can share it.
4. The user opens the link and sets their own password. Status becomes **Active**.
5. An audit entry is recorded.

**Reset a password:** the admin clicks "Reset password". A new one-time link is issued and the old password stops working. Audit entry recorded.

**Deactivate:** the user can no longer log in, and their existing sessions end. Audit entry recorded. Admins can't deactivate themselves or change their own role, so every school always keeps at least one active school admin. Reactivating a user who never set a password issues a fresh activation link.

**Login:** email + password. Every attempt, successful or failed, is recorded in login history with time, IP address and browser. Repeated failures are rate-limited.

## How it gets made (builder's calls, stated for review)

**Repository:** follows the existing layout (`frontend/`, `backend/`, `docker-compose.yml` at the root, `.env.example`).

**Backend: Django 5.2 LTS + Django REST Framework**
- Python: use the installed 3.14 if every dependency supports it; otherwise pin 3.13. Record the version in the README.
- PostgreSQL runs in Docker Compose, so every teammate gets the same database. Only the database runs in Docker; Django runs in a local virtual environment.
- Apps for this slice: `schools`, `accounts`, `audit`, under `backend/apps/`.
- **Custom user model from the first migration** (`accounts.User`). Swapping it later is very painful, so it's done now. It logs in by email and has these fields:
  - `full_name`
  - `phone`
  - `role`
  - `school` (empty only for `super_admin`)
  - `preferred_language` (`en`/`my`)
  - `is_active`

  Status shown to admins: **Inactive** if deactivated, otherwise **Pending** if no password is set yet, otherwise **Active**.
- **School isolation:**
  - every school-owned model has a `school` foreign key
  - API views get their data through a shared base class that always filters by the signed-in user's school
  - tests prove that one school's admin can't read or change another school's users, by listing, ID guessing or editing
- **Roles:** DRF permission classes per role, enforced on the server; the frontend only hides links.
- **Audit:** an `AuditLog` model with these fields:
  - school
  - actor
  - action
  - target type and ID
  - before/after changes (JSON, never password data)
  - IP address
  - time

  Writes go through one service function, so no view can forget them.
- **Login history:** a `LoginEvent` model recording user (if known), email tried, success, IP address, browser and time.
- **Activation links** use Django's signed one-time token mechanism, valid for 72 hours. Using a link once invalidates it.
- **Authentication:** Django **session cookies + CSRF**, not JWT. The browser only ever talks to the Next.js address, which forwards `/api/*` to Django: a Next.js rewrite in development, Nginx later. Same origin means simple, secure cookies (httpOnly, no tokens in browser storage).
- **API docs:** drf-spectacular (OpenAPI) at `/api/docs/`.
- **Tests:** pytest + pytest-django, written before the code (test-driven).
- A `seed_demo` management command creates a demo school, a school admin and sample users for every role, for the 30 Dec demo.

**API for this slice** (all under `/api/`):

| Endpoint | Who | Purpose |
|---|---|---|
| `GET auth/csrf/` | anyone | Sets the CSRF cookie |
| `POST auth/login/`, `POST auth/logout/` | anyone / signed in | Session login and logout |
| `GET auth/me/` | signed in | Current user: id, name, email, role, school, language |
| `POST auth/activate/` | anyone with a valid link | Set password and activate |
| `GET/POST admin/users/` | school admin | List (search, filter by role/status, paginated) and create |
| `GET/PATCH admin/users/{id}/` | school admin | View and edit |
| `POST admin/users/{id}/activate/`, `.../deactivate/`, `.../reset-password/` | school admin | Account actions |
| `GET admin/users/{id}/login-history/` | school admin | Login history for one user |
| `GET admin/audit-logs/` | school admin | School audit log (filter by user and action) |
| `GET admin/dashboard/summary/` | school admin | Student, teacher and staff counts |

`auth/me` and the session login are the **shared contract** for teammates. Every portal uses them.

**Frontend: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui**
- Routes:
  - `app/login`
  - `app/activate`
  - `app/admin/...` (dashboard, users, users/[id], audit log)
  - placeholder `app/{finance,faculty,students,parents}/page.tsx`
- **Theme:** `frontend/styles/theme.css` stays the source of truth. Tailwind and shadcn colours map to those variables, so the team never writes raw colour values. Design System v1 sizes apply: sidebar 256 px, header 64 px, 40 px buttons, 12 px card radius, Inter + Noto Sans Myanmar.
- **Shared components in `frontend/components/`:**
  - DashboardLayout, Sidebar and Header
  - StatCard, DataTable and StatusBadge
  - Button, FormInput, Modal and SearchBar
  - Pagination, Loading and EmptyState

  These are built generically, so other portals reuse them.
- Data: TanStack Query. Forms: React Hook Form + Zod. Icons: Lucide.
- **Burmese/English:** next-intl without language prefixes in URLs. All UI text lives in `messages/en.json`, so adding Burmese means adding `messages/my.json`.
- Route protection: middleware sends signed-out visitors to `/login` and users with the wrong role to their own portal. The server still enforces every permission.

**Delivery:** two pull requests from `dev/admin` into `main`, so teammates aren't blocked waiting for the whole slice.
1. **Foundation:** project setup, database, user model, roles, school isolation, login, `auth/me`, layout and theme, placeholder portals, seed data.
2. **User Management:** the admin screens and endpoints, audit log, login history and dashboard counts.

## Left to the builder

- Exact library versions: pin whatever installs cleanly. Check Django and DRF support for Python 3.14.
- Pagination size, table column order, empty-state wording.
- Rate-limit thresholds for failed logins (default: 5 failures per 15 minutes per email + IP).
- Whether login history is a tab on the user page or its own page.

## Open for the team

- Font: Inter (Design System v1) or Figtree (theme chooser). This slice uses Inter.
- Students and parents often have no email address. A later slice needs phone-number or ID-based login for them; slice 1 requires email.
