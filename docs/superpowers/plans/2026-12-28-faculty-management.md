# Admin Slice 6 (Faculty Management) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the school admin one record per staff member (teaching or not, with an optional linked login) and a daily staff attendance sheet that is marked, then closed month by month, at `/admin/faculty`. Give Finance (payroll) and Faculty (profile, leave page) small read helpers over that data.

**Architecture:**
- A new Django app, `backend/apps/staff/`: models, a service layer that owns every write rule (marks, closing a month, linking a login, staff date rules), `selectors.py` (the teammate contract), `sheets.py` (the admin screens' day and month read models), serializers, views, its own `urls.py` and a Django admin that can't change dates or marks.
- Every write to marks and every close locks the school row first, so a save and a close for one school run one after the other. Views, the seed and any later import call the same services.
- The frontend adds `/admin/faculty` with a Staff tab and an Attendance tab (Day / Month). It reuses the shared Admin components and keeps its strings in `admin.staff`.
- Two tracks run in parallel against the **API contract** below: backend (Tasks 1–4) and frontend (Tasks 5–7). Task 8 integrates them and adds the e2e test.

**Tech Stack:**
- Backend: Django 5.2 + DRF 3.18, PostgreSQL (the local server is PostgreSQL 18), drf-spectacular 0.30. Tests: pytest + pytest-django, freezegun.
- Frontend: Next.js 16.5.3 App Router, TanStack Query 5, React Hook Form + Zod 4, next-intl, shadcn `Tabs`. Tests: Vitest (jsdom) and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-faculty-management-design.md` (binding, including its builder's calls and the owner's confirmation that a closed month is not reopened in this slice).

**Revision: pre-flight fixes (2026-12-28).** Applied `.superpowers/sdd/2026-12-28-faculty-management/preflight-review.md` (0 Critical, 9 Important, 17 Minor) and the controller's rulings on it:
- I-1 `month.closeGaps` split into `month.closeNoGaps` + `month.closeGaps` (the parity test)
- I-2 `SchoolStaffField` declares `queryset=StaffMember.objects.none()` (spectacular)
- I-3 only `DayEntrySerializer.status` is a `ChoiceField`; response `status` fields are plain strings (enum collision)
- I-4 one `staffMessageText` in Task 5, used by Tasks 6 and 7 (no `useStaffText`)
- I-5 the Django admin can't edit a staff member's dates or login
- I-6 the Month empty state shows only when there are no rows
- I-7 (controller: keep R7) a closed month's list can gain an all-zero row or lose a mark-less one; stated in §7c's Finance note and the PR, pinned by `test_closed_month_list_gains_a_back_dated_zero_row`
- I-8 tests for an edit that keeps `left_on` empty once a month is closed, and for linking a foreign login through `link-account`
- I-9 and the controller: backend worktrees copy `.env` too and run the absolute shared venv
- minors: M-1 test name; M-2 database created with psycopg; M-3 the view-switch test; M-4 service tests in their own file (no two-pass split); M-5 the create-with-user response; M-6 the seed links logins without `link_account`; M-7 the phone message; M-8 audit before delete; M-9 `staff_with_month_counts` is public; M-10 the `docs/i18n.md` heading; M-11 fallback strings in `git add`; M-12 "contains"; M-13 the search debounce; M-14 exact URLs; M-15 link race, 501 entries, a weekend seed; M-16 the guard also catches in-app links; M-17 the base commit
- proportion: test setup in Tasks 1–4 shortened to givens plus the exact asserts (controller ruling); no value, message or test name dropped. The task graph didn't change.

## Dependency graph

```
Track A (backend)                                   Track B (frontend)

Task 1  staff app: models, services, selectors       Task 5  foundation: types, service hooks, Zod,
   │                                                         helpers, ALL strings, audit labels, nav,
   ├──► Task 2  staff records API ──► Task 3  attendance API       page shell + unsaved guard + stub tabs
   │                                     │                    │
   └──► Task 4  seed + team guide §7c    │                    ├──► Task 6  Staff tab
                (DB zeeqwat_staff2)      │                    └──► Task 7  Attendance tab (Day + Month)
                                         │                               │
                                         └──────────► Task 8  integration, e2e, PR text ◄┘
```

- **Tasks 1 and 5 start together** (from the plan commit on `dev/admin-staff`).
- Tasks 2 and 4 start together from the merged Task 1. Task 3 starts from the merged Task 2 (it extends Task 2's `serializers.py`, `api.py` and `urls.py`).
- Tasks 6 and 7 start together from the merged Task 5. They share no files (apart from the fallback-string rule below).
- Task 8 runs on `dev/admin-staff` after Tasks 3, 4, 6 and 7 are merged.

## Global Constraints

The project rules in `docs/team-guide.md` (all of it, including the §7a conventions this slice copies) and `docs/i18n.md` bind every task.

**Scope (owner's decisions, from the spec)**
- In: staff records, an optional linked login, daily marks (present, late, absent, on leave) with an optional note, closing a month, the read helpers, the `/admin/faculty` page, demo data.
- Out: leave requests, types and balances; salaries and payroll; staff self check-in; timetable and substitutions; staff documents; **reopening a closed month**; half days and overtime; a school calendar; Excel import and export; dashboard counts from staff records.
- No changes to `apps/academics`, `apps/students`, `apps/accounts` (other than the one `seed_demo.py` hook), the dashboard, `frontend/types/api.ts` (import from it, never edit it), or another portal's files (`app/faculty/**`, `app/parents/**`, `app/finance/**`, `apps/finance/**`).
- Teacher allocation stays on `User`. Nothing points `TeachingAssignment` or `Section` at staff records.

**Git and parallel work**
- The controller commits this plan on top of the current `dev/admin`; the slice branch `dev/admin-staff` starts from that commit.
- Each task runs in **its own git worktree** on its own branch, made from the slice branch (or from the merged commit of the tasks it depends on): Task 1 `admin/staff-models`, Task 2 `admin/staff-records-api`, Task 3 `admin/staff-attendance-api`, Task 4 `admin/staff-seed`, Task 5 `admin/staff-foundation`, Task 6 `admin/staff-staff-tab`, Task 7 `admin/staff-attendance-tab`. Task 8 runs on `dev/admin-staff` itself. The controller merges each reviewed task into `dev/admin-staff` with `git merge --no-ff`.
- **File ownership.** A parallel task edits only the files in its own **Files** block.
  - `frontend/messages/en.json` and `my.json` belong to **Task 5**, which adds every string now. If Task 6 or 7 finds a string truly missing, it adds it in both files **inside its own group object** (Task 6: `admin.staff.list`, `admin.staff.form`; Task 7: `admin.staff.attendance`, `admin.staff.day`, `admin.staff.month`, `admin.staff.rowErrors`), never at the end of `admin.staff`, adds both files to its `git add`, and says so in its report.
  - `backend/apps/audit/models.py` belongs to Task 1; `frontend/lib/audit-format.ts` (and its test) to Task 5.
- **Wave-1 shared files: hooks only.**
  - `backend/config/settings.py`: one line, `"apps.staff"` at the end of `INSTALLED_APPS` (Task 1).
  - `backend/config/urls.py`: one line, `path("api/admin/", include("apps.staff.urls")),` directly **before** `path("api/admin/", include(admin_router.urls)),` (Task 2).
  - `seed_demo.py`: one import line and one call line (Task 4).
  - `AuditAction`: a block **appended at the end** under `# Faculty management (admin slice 6)` (Task 1). `frontend/lib/audit-format.ts`: actions and fields appended at the end of their lists under `// Faculty management (admin slice 6).` (Task 5).
  - `frontend/lib/admin-nav.ts`: `built: true` on `faculty` only; `admin-nav.test.ts` and `e2e/foundation.spec.ts` changed for this slice only (Task 5).
  - `docs/team-guide.md`: a new `## 7c. Staff data: use the helpers` directly before `## 8. Tests` (Task 4). `docs/i18n.md`: a heading and one bullet at the end of the file (Task 5).
  - No README change (R16).
- **Worktree setup.**
  - Every worktree: copy the repo-root `.env` into the worktree root (gitignored, never commit it). `backend/config/settings.py` reads `<worktree root>/.env`; without it every backend command fails on `DJANGO_SECRET_KEY`. `next.config.ts` throws without `BACKEND_URL`.
  - Frontend: `npm ci` in `frontend/` once; `npx next typegen` before the first `npx tsc --noEmit`.
  - Backend: worktrees have no `.venv`. Run every backend command from the worktree's `backend/` with the shared venv by its absolute path, written **`$PY`** below: `PY=C:/Users/asus/project_zeequat/backend/.venv/Scripts/python`. Set this slice's own database on the command line (it overrides `.env`): `POSTGRES_DB=zeeqwat_staff`. When two backend tasks of this slice run at the same time (Task 4 next to Task 2 or 3), **Task 4 uses `POSTGRES_DB=zeeqwat_staff2`**. pytest-django creates `test_<name>` from it.
  - Never start a background process with a bare `&`.
- Commit messages: `admin: <what changed>`, a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Every commit step lists its `git add` paths; never `git add -A` or a whole folder.

**Backend**
- Authentication is Django sessions + CSRF. Signed out = **401** (`SessionAuthentication401`); signed in with another role = **403**. Every endpoint uses `IsSchoolAdmin`.
- Every model has a `school` FK with `on_delete=PROTECT`. Views put `SchoolScopedMixin` first (directly or through `AuditedSchoolViewSet`); another school's id on a detail route = **404**.
- Serializers extend the fail-closed `SchoolScopedSerializer` (or `SchoolScopedFieldsMixin`), leave `school` out of `fields`, scope every writable related field, and set `validators = []`.
- "Today" is `timezone.localdate()` (Asia/Yangon), called through `from django.utils import timezone` so tests can monkeypatch it.
- Digits in regexes are `[0-9]`, never `\d` (Python's `\d` also matches Burmese digits).
- Month names in messages come from a fixed tuple `MONTH_NAMES = ("January", …, "December")`, never `strftime("%B")`.
- **Schema enums (I-3):** the only `ChoiceField` named `status` is `DayEntrySerializer.status` (one component, so it becomes `DayEntryStatusEnum`). The response `status` fields (staff row, day row) are plain strings: `extend_schema_field(OpenApiTypes.STR)` on the staff row's method field, a nullable `CharField(read_only=True)` on the day row. `settings.py` gets no `ENUM_NAME_OVERRIDES`.
- Every create, update, delete, link, unlink, mark and close is audited with `record_audit` (`changes` JSON-safe; dates as ISO strings). An update that changes nothing writes no entry. The demo seed writes none (R6).
- Schema: `tests/test_models.py::test_api_schema_generates_without_warnings` runs `spectacular --fail-on-warn`. Annotate APIViews, actions and method fields. Nothing may read `request.user.school` unguarded in a serializer `__init__` or `get_queryset`.

**Frontend**
- Colours only from `styles/theme.css` variables. Buttons 40 px tall. Cards `rounded-(--card-radius)`, 24 px padding. Body 14 px.
- All visible text in `messages/en.json` **and** `messages/my.json`, under `admin.staff` (plus the shared `audit.actions.*` and `audit.fields.*` labels). Burmese is Myanmar Unicode in the `-ပါသည်` / `-ပါ` register. The parity and no-Zawgyi tests must pass.
- **Display rule:** every staff name and position on screen goes through `localName(en, my, locale)` from `lib/academic-helpers.ts`. The staff table and form may show both names side by side.
- **API messages on screen:** always through Task 5's `staffMessageText`, never re-implemented.
- 390 px: no page-level horizontal scroll; tables and the tab list scroll inside their own boxes; the Day sheet's four mark buttons wrap under the name and stay 40 px tall.
- Reuse `DataTable`, `Modal` (never raw `Dialog`), `FormInput`, `ToneBadge`, `SearchBar`, `Pagination`, `EmptyState`, `Loading`, `useUrlFilters` (page in `<Suspense>`), `localName`, `usedByEntries`, `apiErrorToFieldErrors`, and from `lib/finance-oversight.ts` `yangonToday`, `formatDay`, `asLocale` (import, don't copy). Native `<select>` styled like `AllocationTab`'s select, with a `Label`.
- `apiFetch` for every call; unsafe requests fetch the CSRF cookie first when missing (as `services/students.ts` does). A 401 is handled globally (`app/providers.tsx`); a 403 is the tab's to show.
- Tests mock `next/navigation` with `createNavigationMock("/admin/faculty")` from `@/test/url-navigation-mock` and call `setTestUrl("/admin/faculty")` in `beforeEach`; mocked `fetch` answers by path. Tests that depend on today use `vi.useFakeTimers({ toFake: ["Date"] })` and `vi.setSystemTime(new Date("2026-12-28T10:00:00+06:30"))`.

**Checks**
- Backend, per task, from the worktree's `backend/` with the task's database: `POSTGRES_DB=<db> "$PY" -m pytest -q -W error`; `POSTGRES_DB=<db> "$PY" manage.py check`; `POSTGRES_DB=<db> "$PY" manage.py makemigrations --check --dry-run`; `POSTGRES_DB=<db> "$PY" manage.py spectacular --fail-on-warn --validate --file NUL`.
- Frontend, per task: `cd frontend && npm test && npx tsc --noEmit && npm run lint`. Tasks 5 and 8 also run `npm run build`.
- Known flake: `app/admin/users/CreateUserModal.test.tsx` can time out under CPU load. If only it fails, rerun it alone (`npx vitest run app/admin/users/CreateUserModal.test.tsx`) before concluding anything.

**Servers and e2e (Task 8 only)**
- Ports 3000 and 8000 belong to another project: never use or stop them. ZeeQwat e2e runs on **3100/8100**: Django with `FRONTEND_URL=http://localhost:3100` and `runserver 8100 --noreload`; Next with `BACKEND_URL=http://localhost:8100 npm run dev -- -p 3100`; a local, uncommitted `frontend/playwright.3100.config.ts` overriding `use.baseURL` to `http://localhost:3100`; against a **fresh database** (`migrate`, then `seed_finance`, which runs `seed_demo` first). Warm the pages once before the run. Stop only the servers Task 8 started, by PID.
- E2E is lockout-safe (successful sign-ins only), independent of test order, and safe to rerun on the same database (names carry `RUN = Date.now().toString().slice(-6)`). The full e2e suite must pass, not just the new file.

## Review Focus

1. **A save that races a close** (two admins, or one admin with two tabs). Expected: the close wins, the save is refused with "November 2026 is closed. Its attendance can't change.", and no mark is written. The services check "closed" only **after** locking the school row. Tests: Task 1 `test_save_rechecks_closed_month_under_the_school_lock` and `test_close_on_the_last_day_and_locks_the_school_row`; Task 3 `test_put_day_refusals`.
2. **Today is the 1st of a month, a weekend, or yesterday was a weekend.** Expected: the seed closes the previous month in full, marks only past weekdays of the current month, and never fails; the e2e flow still finds a past month to close. Tests: Task 4 `test_seed_on_the_first_of_a_month`, `test_seed_on_a_weekend`; Task 8's e2e picks the newest open month **before** the current one and marks its 1st.
3. **Editing a long-serving person once a month is closed** (phone, deactivation; `left_on` stays empty). Expected: saved; only a date change that touches a closed month is refused. Tests: Task 1 `test_staff_date_edits_into_a_closed_month_are_refused`; Task 2 `test_dates_cannot_cut_off_marks_or_move_into_a_closed_month`.
4. **A Burmese UI meeting the API's English refusals** (messages with a code, a date or a month in them) **and Burmese digits typed into the phone field.** Expected: every refusal the contract lists shows in Burmese with the date or month formatted for the locale; `၀၉ ၄၅၀` is sent as `09 450`. Tests: Task 5 `staffMessageText` / `rowErrorKey` / `staffSchema` asserts; Task 6 `shows the server's refusal in Burmese on its field`.
5. **Staged marks lost by leaving the day** (changing the date, switching to Month, the Staff tab or a sidebar link). Expected: a "Discard unsaved changes?" dialog; "Keep editing" keeps everything. Tests: Task 5 `unsaved-guard.test.tsx` and `asks before leaving the Attendance tab with unsaved changes`; Task 7 `asks before changing the date with unsaved changes`.

---

## API contract (both tracks build against this)

**Conventions**
- Everything is under `/api/admin/`, school admins only (401 signed out, 403 other roles).
- Updates are **PATCH** (`AuditedSchoolViewSet` has no PUT); `PUT` exists only on `staff-attendance/day/`. Delete returns **204**.
- `staff/` is paginated, 20 per page (`{count, next, previous, results}`, `?page=`). `account-options/` is a plain array.
- Errors:
  - field errors `400 {"<field>": ["<msg>"]}`
  - business rules and database races `400 {"detail": "<msg>"}`
  - blocked delete `400 {"detail": "Can't delete this staff member. It is still used by: staff attendance (<n>).", "used_by": {"staffattendance": <n>}}`
  - a day save with refused rows `400 {"detail": "Nothing was saved. Fix the marked rows and try again.", "rows": {"<staff id>": "<msg>", ...}}` (R1)
- Dates are `"YYYY-MM-DD"`; `created_at`, `updated_at`, `closed_at` are ISO datetimes.

**Shapes**
- **Staff row:** `{id, staff_code, full_name, name_my, position, position_my, staff_type, joined_on, left_on, phone, email, address, is_active, status, user, created_at}`.
  - `staff_type`: `"teaching"` | `"non_teaching"`. `left_on`: date or `null`. `email`, `address`, `name_my`, `position_my`: `""` when blank, never `null`.
  - `status` (read-only string): `"inactive"` if `is_active` is false; else `"left"` if `left_on` is before today; else `"active"` (on the last working day itself the person is active).
  - `user` (read-only in responses): `{id, email, full_name, role, is_active}` or `null`. `role` is the login's **current** role, any of `Role`.
- **Staff write body:** `staff_code` (required, trimmed, ≤ 20), `full_name` (required, ≤ 150), `name_my` (≤ 150, default `""`), `position` (required, ≤ 100), `position_my` (≤ 150, default `""`), `staff_type` (required), `joined_on` (required), `left_on` (date or `null`, default `null`), `phone` (required, ≤ 30, `^(?=.*[0-9])[0-9+\- ]+$` after trimming), `email` (valid email or `""`, default `""`), `address` (≤ 300, default `""`), `is_active` (default `true`), and on **create only** `user` (id or `null`, default `null`). On PATCH, `user` is ignored (use link / unlink).
- **Account option:** `{id, full_name, email, phone, role}` (R3).
- **Staff brief** (inside attendance rows): `{id, staff_code, full_name, name_my, position, position_my, staff_type, is_active}`.
- **Person ref:** `{id, full_name}`.
- **Day sheet:** `{date, month_closed, rows: [{staff: <brief>, status, note, marked_by: <person ref> | null, updated_at: <datetime> | null}]}`. `status` is `"present"` | `"late"` | `"absent"` | `"leave"` | `null` (not marked). Rows are `active_staff(school, date)` plus anyone already marked that day; teaching staff first, then non-teaching, each by `full_name`, then `staff_code`.
- **Month view:** `{year, month, closed, closed_at, closed_by: <person ref> | null, can_close, school_days_marked, rows: [{staff: <brief>, present, late, absent, leave, marked, gaps}]}`.
  - `school_days_marked`: the number of distinct dates in the month on which anyone of the school was marked.
  - `rows`: each person employed on at least one day of the month (`joined_on ≤ last day` and (`left_on` null or `left_on ≥ first day`)) or marked in it; `is_active` ignored (the spec's rule for `all_staff_attendance_month`). Teaching first, then by name.
  - `gaps`: of the school days marked, the days on which this person was employed but not marked.
  - `can_close`: not closed, and today ≥ the month's last day, and `school_days_marked > 0`.

**Endpoints**

| Endpoint | Body / params | Answer |
|---|---|---|
| `GET staff/` | `search`, `staff_type`, `status`, `login`, `page` | Paginated staff rows, ordered `full_name, staff_code, id`. `search`: icontains on `full_name`, `name_my`, `staff_code`, `phone`, `position`. `status`: `active` / `left` / `inactive` (absent = all). `login`: `linked` / `none`. |
| `POST staff/` | staff write body | 201 staff row |
| `GET`, `PATCH`, `DELETE staff/{id}/` | PATCH: any write field but `user` | 200 / 200 / 204 |
| `POST staff/{id}/link-account/` | `{user}` | 200 staff row |
| `POST staff/{id}/unlink-account/` | none | 200 staff row (the record is kept) |
| `GET staff/account-options/` | none | `[account option]`: active `faculty`, `finance` and `school_admin` logins of this school that no staff record uses, ordered `full_name, email` |
| `GET staff-attendance/day/` | `date` (default today) | day sheet |
| `PUT staff-attendance/day/` | `{date, entries: [{staff, status, note}]}` | the fresh day sheet |
| `GET staff-attendance/month/` | `year`, `month` (default: the current month) | month view |
| `POST staff-attendance/month/close/` | `{year, month}` | the month view, now closed |

- `PUT day` entries: `staff` an id of this school (else a DRF field error inside `entries[i]`), `status` one of the four or `null` (clears a mark), `note` optional, trimmed, ≤ 200, default `""`. At most 500 entries. Unchanged entries are skipped and write no audit entry. The save is all or nothing.
- `year` is a whole number 2000–2100, `month` 1–12 (DRF's own messages).

**Exact messages.** The frontend turns each into text with `staffMessageText` (Task 5): `admin.staff.messages.<key>`, `admin.staff.errors.phone` for the phone rule, per-row ones to `admin.staff.rowErrors.<key>` through `rowErrorKey`.

| Message | Returned as | Key |
|---|---|---|
| Staff code {code} is already used. | `staff_code` / `detail` (race) | `staffCodeTaken` |
| Use digits, spaces, + and - only. | `phone` | `errors.phone` |
| The leaving date can't be before the joined date. | `left_on` / `detail` (database check) | `leftBeforeJoined` |
| The joined date can't be after this person's first attendance mark ({date}). | `joined_on` | `joinedAfterFirstMark` |
| The leaving date can't be before this person's last attendance mark ({date}). | `left_on` | `leftBeforeLastMark` |
| {Month} {year} is closed. Its attendance can't change. (e.g. "November 2026 is closed. Its attendance can't change.") | `detail` (save, clear) / `joined_on`, `left_on` (staff date edit) | `monthClosed` |
| This login is already linked to another staff member. | `user` (create) / `detail` (link, race) | `accountTaken` |
| Unlink the current login first. | `detail` | `unlinkFirst` |
| This staff member has no linked login. | `detail` | `noAccount` |
| You can't mark a day in the future. | `detail` (PUT) / `date` (GET) | `futureDay` |
| Nothing was saved. Fix the marked rows and try again. | `detail` with `rows` | `rowsRefused` |
| {name} wasn't on staff on this day. | `rows` | row `notEmployed` |
| {name} is inactive. Reactivate them to mark a new day. | `rows` | row `inactive` |
| {name} is in this save more than once. | `rows` | row `duplicate` |
| Choose a status for {name} before adding a note. | `rows` | row `noteNeedsStatus` |
| This month is already closed. | `detail` | `alreadyClosed` |
| You can close a month on its last day or later. | `detail` | `closeTooEarly` |
| Nothing is marked in this month yet. | `detail` | `nothingMarked` |
| Choose one of: active, left, inactive. | `status` (list filter) | as sent |
| Choose one of: teaching, non_teaching. | `staff_type` (list filter) | as sent |
| Choose one of: linked, none. | `login` (list filter) | as sent |

`{date}` is ISO (`2026-11-03`), `{name}` is the staff member's `full_name`. DRF's own messages (required, too long, invalid id, invalid choice) stay in English on the Burmese UI, as in earlier slices.

**Audit actions** (`AuditAction`, Task 1; labels Task 5):
- `staff.created|updated|deleted`, `changes` over `staff_code, full_name, name_my, position, position_my, staff_type, joined_on, left_on, phone, email, address, is_active` (created `[None, v]`; updated a diff; deleted `[v, None]`).
- `staff.account_linked` `{"user": [None, email]}` and `staff.account_unlinked` `{"user": [email, None]}`.
- `staff_attendance.created|updated|deleted`, one entry per changed mark, target the `StaffAttendance` row (a cleared mark is audited **before** its delete, so `target_id` is its id), `changes` **always** all three of `date`, `status`, `note` as `[before, after]`.
- `staff_attendance.month_closed`, target the `AttendanceMonthClose` row, `changes` `{"year": [None, y], "month": [None, m]}`.

---

## Controller rulings / planner rulings

The spec is binding; these settle what it leaves open or what the code makes work differently.

- **R1. Per-row refusals.** A day save with refused rows answers `{"detail": ROWS_REFUSED, "rows": {"<staff id>": msg}}`; month-closed and future-day refusals stay plain `detail`.
- **R2. The staff-code race message keeps the code.** `integrity_messages` holds static strings, so `StaffMemberViewSet` stashes the code being saved in `before_save` and overrides `_integrity_rule_error` to format `"Staff code {code} is already used."` (and map `staff_left_not_before_joined` to the leaving-date message).
- **R3. `account-options` also returns `phone`**, because "Fill from a login" fills the phone.
- **R4. Updates are PATCH**, as for every `AuditedSchoolViewSet`.
- **R5. Create with `user`** runs in one transaction: `staff.created`, then `services.link_account` (so `staff.account_linked`); the response renders the row `link_account` returns. A link refused under the lock rolls the create back.
- **R6. The seed calls the services with `audit=False`** (same lock, same closed-month check; `_demo_academics` writes no audit entries either; without the flag the first seed would write ~360). It links logins by setting `user` directly. `marked_by` and `closed_by` are `admin@demo`.
- **R7 (controller: kept). "Staff-date edit into a closed month" is checked on update only.** A change to `joined_on` or `left_on` is refused when any day whose employment it changes lies in a closed month. **Creating** a back-dated record is allowed (the e2e needs one), and deleting a mark-less record is allowed (spec). So a closed month's list can **gain an all-zero row or lose one**; existing people's figures never change. Stated in §7c's Finance note and the PR, pinned by `test_closed_month_list_gains_a_back_dated_zero_row`.
- **R8. `GET day` with a future date answers `400 {"date": ["You can't mark a day in the future."]}`.**
- **R9. `apps/staff/sheets.py`** holds the admin screens' day and month read models, so `selectors.py` stays the teammate contract (plus one admin-only helper, `staff_with_month_counts`, marked as not in §7c).
- **R10. "One query" for `all_staff_attendance_month`** means one counts query; with the closed check it is at most 2 queries.
- **R11. `entries[i].staff` is a lazy `SchoolStaffField`**: `SchoolStaffField(queryset=StaffMember.objects.none())`, a `PrimaryKeyRelatedField` overriding `get_queryset()` to return the request user's school's staff at validation time. `SchoolScopedFieldsMixin` scopes fields in `__init__`, when a nested list child has no context, so it would refuse every id; the declared queryset gives spectacular the model.
- **R12. The staff delete confirm lives in `StaffFormModal`** with `admin.staff` strings. `DeleteRecordModal`'s texts sit in `admin.academics` and would print the raw key `staffattendance`.
- **R13. The seed sets `joined_on` and `left_on` on create only** (the former cleaner's `left_on` is relative to the first seed day).
- **R14. The month-close audit `changes` use `[None, value]` pairs**, the shape `formatChanges` reads.
- **R15. An unsaved-changes guard in the page shell** (`unsaved-guard.tsx`): the Day view reports staged changes; the tab switch, the Day/Month switch, the date change and any in-app link click (a capture-phase listener on `a[href]`) ask before discarding; `beforeunload` covers reloads.
- **R16. `docs/i18n.md` gets two lines (a heading and the spec's "please check" bullet), no glossary rows; no README change.**
- **R17. Per-row error texts on the Day sheet omit the name** (they sit on the person's row).
- **R18. The Month view's picker is "Previous month" / "Next month" buttons** around the month label; "Next month" stops at the current month.
- **R19. The Django admin can't change what the API guards (I-5):** `StaffMember`'s `joined_on`, `left_on` and `user` are read-only on change; `StaffAttendance` and `AttendanceMonthClose` are fully read-only.

---

## File Structure

```
backend/apps/staff/__init__.py, apps.py
backend/apps/staff/models.py           StaffType, MarkStatus, StaffMember, StaffAttendance, AttendanceMonthClose (Task 1)
backend/apps/staff/migrations/0001_initial.py  (generated, Task 1)
backend/apps/staff/admin.py            dates and login read-only on change; marks and closes read-only (Task 1)
backend/apps/staff/services.py         messages, lock_school, MarkEntry, save_day, close_month, link/unlink, check_staff_dates (Task 1)
backend/apps/staff/selectors.py        the teammate helpers + staff_with_month_counts (Task 1)
backend/apps/staff/serializers.py      staff serializers (Task 2) + attendance serializers (Task 3)
backend/apps/staff/api.py              StaffMemberViewSet (Task 2) + StaffDayView, StaffMonthView, StaffMonthCloseView (Task 3)
backend/apps/staff/urls.py             router + attendance paths (Task 2, extended in Task 3)
backend/apps/staff/sheets.py           day_sheet, month_view (Task 3)
backend/apps/accounts/management/commands/_demo_staff.py   seed_staff (Task 4)
backend/tests/staff_factories.py       make_staff, mark, close (Task 1)
frontend/types/staff.ts, services/staff.ts, lib/staff-forms.ts, lib/staff-helpers.ts   (Task 5)
frontend/app/admin/faculty/page.tsx, unsaved-guard.tsx      (Task 5)
frontend/app/admin/faculty/StaffTab.tsx       stub in Task 5, built in Task 6; StaffFormModal.tsx (Task 6)
frontend/app/admin/faculty/AttendanceTab.tsx  stub in Task 5, built in Task 7; DayView.tsx, MonthView.tsx (Task 7)
frontend/e2e/staff-management.spec.ts  (Task 8)
```

Test factories (`backend/tests/staff_factories.py`, imported as `from staff_factories import make_staff`). They write straight to the database and skip every rule:
- `make_staff(school, staff_code="T-001", full_name="Daw Hnin Wai", *, staff_type="teaching", position="Teacher", joined_on=date(2020, 1, 6), left_on=None, is_active=True, user=None, name_my="", phone="09 400 000 001") -> StaffMember`
- `mark(staff, day, status="present", note="", marked_by=None) -> StaffAttendance` (school from the staff member)
- `close(school, year, month, closed_by=None) -> AttendanceMonthClose`

In the backend tests below, every module freezes today with an autouse fixture, `monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 12, 28))` (a Monday), unless a test says otherwise. "Givens" lines list the rows a test creates with the factories; the asserts are exact.

---

# Track A: Backend

### Task 1: Staff app: models, services and selectors

**Files:**
- Create: `backend/apps/staff/{__init__,apps,models,admin,services,selectors}.py`, `backend/apps/staff/migrations/{__init__,0001_initial}.py` (generated)
- Modify: `backend/config/settings.py` (append `"apps.staff"`), `backend/apps/audit/models.py` (append the block)
- Test: `backend/tests/staff_factories.py`, `backend/tests/test_staff_models.py`, `backend/tests/test_staff_services.py`, `backend/tests/test_staff_selectors.py`

**Interfaces:**
- Consumes: `School`, `User`, `Role`; `RuleError` (`apps/schools/api_base.py`); `record_audit`; `AuditAction`.
- Produces, `models.py`:
  - `StaffType(TextChoices)`: `TEACHING = "teaching", "Teaching"`, `NON_TEACHING = "non_teaching", "Non-teaching"`.
  - `MarkStatus(TextChoices)`: `PRESENT = "present"`, `LATE = "late"`, `ABSENT = "absent"`, `LEAVE = "leave", "On leave"`.
  - `StaffMember(school → "staff_members", staff_code: Char(20), full_name: Char(150), name_my: Char(150, blank, default ""), position: Char(100), position_my: Char(150, blank, default ""), staff_type: Char(20, choices), joined_on: Date, left_on: Date null blank, phone: Char(30), email: EmailField(blank, default ""), address: Char(300, blank, default ""), is_active: bool = True, user: OneToOne(User, null, blank, SET_NULL, related_name="staff_record"), created_at: auto_now_add)`
    - `verbose_name = "staff member"`; ordering `["full_name", "staff_code"]`
    - constraints `staff_code_unique_per_school` on `(school, staff_code)`; `staff_left_not_before_joined`: `CheckConstraint(condition=Q(left_on__isnull=True) | Q(left_on__gte=F("joined_on")))`
    - `status_on(day: date) -> str` (`"inactive"` / `"left"` when `left_on < day` / `"active"`); `employed_on(day: date) -> bool` (`joined_on ≤ day` and (`left_on` null or `day ≤ left_on`))
  - `StaffAttendance(school → "staff_attendance", staff: FK(StaffMember, PROTECT, related_name="attendance"), date, status: Char(10, choices), note: Char(200, blank, default ""), marked_by: FK(User, null, blank, SET_NULL, related_name="+"), updated_at: auto_now)`
    - `verbose_name = verbose_name_plural = "staff attendance"` (so `protected_detail` prints "staff attendance (34)"); ordering `["-date"]`
    - constraint `one_mark_per_staff_per_day` on `(staff, date)`; index `staff_attendance_school_date` on `(school, date)`
  - `AttendanceMonthClose(school → "attendance_month_closes", year: PositiveSmallInteger, month: PositiveSmallInteger, closed_at: DateTime(default=timezone.now), closed_by: FK(User, null, blank, SET_NULL, related_name="+"))`
    - `verbose_name = "closed attendance month"`; ordering `["-year", "-month"]`
    - constraints `one_close_per_school_month` on `(school, year, month)`; `month_close_month_range`: `CheckConstraint(condition=Q(month__gte=1, month__lte=12))`
- Produces, `admin.py` (R19): `StaffMemberAdmin` with `list_filter = ["school", "staff_type", "is_active"]` and `get_readonly_fields(request, obj=None)` returning `["joined_on", "left_on", "user"]` when `obj` is set (help text on the change form: "Edit dates and the login in /admin/faculty."); `StaffAttendance` and `AttendanceMonthClose` with `has_add_permission`, `has_change_permission`, `has_delete_permission` all `False`.
- Produces, `AuditAction` block (appended, comment `# Faculty management (admin slice 6)`): `STAFF_CREATED = "staff.created", "Staff record created"`, `STAFF_UPDATED`, `STAFF_DELETED`, `STAFF_ACCOUNT_LINKED = "staff.account_linked", "Staff login linked"`, `STAFF_ACCOUNT_UNLINKED`, `STAFF_ATTENDANCE_CREATED = "staff_attendance.created", "Staff attendance marked"`, `STAFF_ATTENDANCE_UPDATED` ("changed"), `STAFF_ATTENDANCE_DELETED` ("cleared"), `STAFF_ATTENDANCE_MONTH_CLOSED = "staff_attendance.month_closed", "Staff attendance month closed"`. (`AuditLog.action` has no `choices`, so no audit migration.)
- Produces, `services.py`:
  - Message constants with the contract's exact texts: `STAFF_CODE_TAKEN`, `PHONE_INVALID`, `LEFT_BEFORE_JOINED`, `JOINED_AFTER_FIRST_MARK`, `LEFT_BEFORE_LAST_MARK`, `ACCOUNT_TAKEN`, `UNLINK_FIRST`, `NO_ACCOUNT`, `FUTURE_DAY`, `ROWS_REFUSED`, `NOT_EMPLOYED`, `INACTIVE`, `DUPLICATE`, `NOTE_NEEDS_STATUS`, `ALREADY_CLOSED`, `CLOSE_TOO_EARLY`, `NOTHING_MARKED`; `MONTH_NAMES`; `STAFF_LOGIN_ROLES = (Role.FACULTY, Role.FINANCE, Role.SCHOOL_ADMIN)`.
  - `month_closed_message(year: int, month: int) -> str` → `"November 2026 is closed. Its attendance can't change."`
  - `lock_school(school_id: int) -> School`: `School.objects.select_for_update().get(pk=school_id)`. Module-level, so tests can wrap it.
  - `@dataclass(frozen=True) MarkEntry: staff: StaffMember; status: str | None; note: str = ""`
  - `save_day(*, actor, school, day: date, entries: list[MarkEntry], ip: str | None = None, audit: bool = True) -> int` (marks changed). In one `transaction.atomic()`:
    1. `day > timezone.localdate()` → `RuleError(FUTURE_DAY)` (before the lock).
    2. `lock_school(school.pk)`; then, under the lock, the month closed → `RuleError(month_closed_message(...))`.
    3. Re-read the entries' staff (`StaffMember.objects.filter(school=school, pk__in=…)`) and that day's marks (`select_for_update()`).
    4. Per entry, in order: a staff id seen before → `DUPLICATE`; `status is None` with a non-blank note → `NOTE_NEEDS_STATUS`; unchanged (same status and trimmed note as stored, or no mark and `status is None`) → skip; `status is None` → clear; not `employed_on(day)` → `NOT_EMPLOYED`; no existing mark and not `is_active` → `INACTIVE`. Messages use the staff member's `full_name`.
    5. Any refused row → `RuleError(ROWS_REFUSED, {"rows": {str(staff_id): message}})`; nothing is written.
    6. Create, update (`marked_by=actor`) or delete each changed mark; when `audit`, one `record_audit` per mark with the contract's `changes`, recorded **before** a delete.
  - `close_month(*, actor, school, year: int, month: int, ip=None, audit: bool = True) -> AttendanceMonthClose`: `ValueError` for a month outside 1–12; in one atomic block: `lock_school`, then `ALREADY_CLOSED`, then `timezone.localdate() < last day` → `CLOSE_TOO_EARLY`, then no mark of the school in the month → `NOTHING_MARKED`; create the row (`closed_by=actor`); audit `staff_attendance.month_closed`.
  - `link_account(*, actor, staff: StaffMember, user: User, ip=None) -> StaffMember` and `unlink_account(*, actor, staff, ip=None) -> StaffMember`: the `apps/students/services.py` pattern (lock the user row, then the staff row; `UNLINK_FIRST`; `ACCOUNT_TAKEN` from the `exists()` pre-check or from an `IntegrityError`; `NO_ACCOUNT`), auditing `staff.account_linked` / `staff.account_unlinked` with the email, returning the re-read row. The caller has checked the login's school, role and `is_active`.
  - `check_staff_dates(staff: StaffMember, *, joined_on: date, left_on: date | None) -> dict[str, list[str]]`: field errors for an **update** (empty dict when fine):
    - `joined_on` after the person's first mark → `joined_on: [JOINED_AFTER_FIRST_MARK]` (ISO date); `left_on` set and before their last mark → `left_on: [LEFT_BEFORE_LAST_MARK]`
    - otherwise, a closed month overlapping the days whose employment changes → `month_closed_message` of the earliest such month, on that field. A field whose value didn't change changes no days (so `left_on` `None → None` is never refused). Changed days: for `joined_on`, `[min(old, new), max(old, new) − 1 day]`; for `left_on`, `[min(old, new) + 1 day, max(old, new)]`, where `None` means no end (`None → d` and `d → None` both change `[d + 1, ∞)`).
- Produces, `selectors.py` (every helper filters by school; "today" is `timezone.localdate()`; counts are `{"present", "late", "absent", "leave", "marked"}` with `marked` their sum; month helpers raise `ValueError` for a month outside 1–12):
  - `month_bounds(year: int, month: int) -> tuple[date, date]`
  - `staff_for_user(user) -> StaffMember | None`: the record linked to the login in the login's school, active or not; `None` for a user without a school.
  - `active_staff(school, on_date: date | None = None) -> QuerySet[StaffMember]`: `is_active` and employed on the day (default today), ordered by name.
  - `month_is_closed(school, year, month) -> bool`
  - `staff_attendance_month(staff, year, month) -> dict | None`
  - `all_staff_attendance_month(school, year, month) -> list[tuple[StaffMember, dict]] | None`: everyone employed on a day of the month or marked in it, zeros where unmarked, `is_active` ignored, by name; one counts query.
  - `closed_months(school) -> list[tuple[int, int]]`, newest first.
  - `attendance_for_staff(staff, start: date | None = None, end: date | None = None) -> QuerySet[StaffAttendance]`: newest first, inclusive bounds, open months included.
  - `staff_with_month_counts(school, year, month) -> QuerySet[StaffMember]` (docstring: "admin screens only; not in §7c"): the month's people annotated `present_count`, `late_count`, `absent_count`, `leave_count` with `Count("attendance", filter=Q(date range, status=…))`.

- [ ] **Step 1: Write the factories and the failing tests.** `entry = lambda staff, status="present", note="": MarkEntry(staff=staff, status=status, note=note)`; `save(*e, day=date(2026, 12, 21))` calls `save_day(actor=school_admin, school=school, day=day, entries=list(e))`.
  - `test_staff_models.py` (constraints, status, admin):
    - `test_staff_code_unique_per_school_only`: T-001 in both schools is fine; a second T-001 in `school` → `IntegrityError`.
    - `test_leaving_date_not_before_joined_date`: joined and left 2026-06-01 is fine; left 2026-05-31 → `IntegrityError`.
    - `test_one_mark_per_day_one_close_per_month_and_month_range`: a second mark on 2026-12-01, a second close of 2026-11 in `school` (another school's is fine) and `close(school, 2026, 13)` each → `IntegrityError` (the first two inside `transaction.atomic()`).
    - `test_staff_with_marks_is_protected_and_one_login_one_record`: a marked person's `.delete()` → `ProtectedError`; a second record with the same `user` → `IntegrityError`.
    - `test_status_on_a_day`: `left_on=2026-12-28` → `status_on(2026-12-28) == "active"`, `status_on(2026-12-29) == "left"`; `is_active=False` → `"inactive"`.
    - `test_django_admin_keeps_dates_and_login_read_only`: `admin.site._registry[StaffMember].get_readonly_fields(rf_request, obj)` contains `"joined_on"`, `"left_on"` and `"user"`, and is empty for `obj=None`; `StaffAttendance` and `AttendanceMonthClose` admins answer `False` to `has_change_permission(rf_request)`.
  - `test_staff_services.py`, with these asserts kept verbatim:

```python
def test_save_day_creates_updates_clears_and_audits(school, school_admin):
    # givens: a = T-001, b = T-002 "U Min Thu"
    assert save(entry(a), entry(b, "absent", " Sick ")) == 2
    mark_b = StaffAttendance.objects.get(staff=b)
    assert (mark_b.note, mark_b.marked_by, mark_b.school) == ("Sick", school_admin, school)
    assert AuditLog.objects.get(action="staff_attendance.created", target_id=str(mark_b.pk)).changes == {
        "date": [None, "2026-12-21"], "status": [None, "absent"], "note": [None, "Sick"]}
    assert save(entry(a), entry(b, "late", "Sick")) == 1                                   # a unchanged: skipped
    assert AuditLog.objects.get(action="staff_attendance.updated").changes == {
        "date": ["2026-12-21", "2026-12-21"], "status": ["absent", "late"], "note": ["Sick", "Sick"]}
    a_pk = StaffAttendance.objects.get(staff=a).pk
    assert save(entry(a, None)) == 1 and not StaffAttendance.objects.filter(staff=a).exists()
    deleted = AuditLog.objects.get(action="staff_attendance.deleted")
    assert (deleted.target_id, deleted.changes) == (str(a_pk), {"date": ["2026-12-21", None], "status": ["present", None], "note": ["", None]})
    assert save(entry(a, None)) == 0                                                        # nothing to clear
    assert AuditLog.objects.filter(action__startswith="staff_attendance.").count() == 4

def test_one_bad_row_refuses_the_whole_save(school, school_admin):
    # givens: ok "Daw Hnin Wai"; later "U Min Thu" joined 12-22; gone "Daw Ei Phyu" left 12-20; off "U Aung Naing" inactive; noted "Daw Mya Sein"
    with pytest.raises(RuleError) as exc:
        save(entry(ok), entry(later), entry(gone), entry(off), entry(ok, "late"), entry(noted, None, "x"))
    assert exc.value.message == "Nothing was saved. Fix the marked rows and try again."
    assert exc.value.extra == {"rows": {
        str(later.pk): "U Min Thu wasn't on staff on this day.",
        str(gone.pk): "Daw Ei Phyu wasn't on staff on this day.",
        str(off.pk): "U Aung Naing is inactive. Reactivate them to mark a new day.",
        str(ok.pk): "Daw Hnin Wai is in this save more than once.",
        str(noted.pk): "Choose a status for Daw Mya Sein before adding a note.",
    }}
    assert not StaffAttendance.objects.exists() and not AuditLog.objects.exists()

def test_save_rechecks_closed_month_under_the_school_lock(school, school_admin, monkeypatch):
    s, real_lock = make_staff(school), services.lock_school
    def close_wins(school_id):                     # the close commits while this save waits for the lock
        close(school, 2026, 11)
        return real_lock(school_id)
    monkeypatch.setattr(services, "lock_school", close_wins)
    with CaptureQueriesContext(connection) as ctx, pytest.raises(RuleError, match="^November 2026 is closed"):
        save(entry(s), day=date(2026, 11, 30))
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)
    assert not StaffAttendance.objects.exists()

def test_staff_dates_cannot_cut_off_marks(school):
    s = make_staff(school, joined_on=date(2026, 1, 5)); mark(s, date(2026, 11, 3)); mark(s, date(2026, 12, 21))
    assert check_staff_dates(s, joined_on=date(2026, 11, 4), left_on=None) == {
        "joined_on": ["The joined date can't be after this person's first attendance mark (2026-11-03)."]}
    assert check_staff_dates(s, joined_on=date(2026, 1, 5), left_on=date(2026, 12, 20)) == {
        "left_on": ["The leaving date can't be before this person's last attendance mark (2026-12-21)."]}
    assert check_staff_dates(s, joined_on=date(2026, 11, 3), left_on=date(2026, 12, 21)) == {}

def test_staff_date_edits_into_a_closed_month_are_refused(school):
    close(school, 2026, 11)
    s = make_staff(school, joined_on=date(2026, 12, 1))
    assert check_staff_dates(s, joined_on=date(2026, 11, 20), left_on=None) == {
        "joined_on": ["November 2026 is closed. Its attendance can't change."]}
    assert check_staff_dates(s, joined_on=date(2026, 12, 2), left_on=None) == {}           # only December changes
    t = make_staff(school, "T-002", joined_on=date(2026, 1, 5))
    assert check_staff_dates(t, joined_on=date(2026, 1, 5), left_on=None) == {}             # nothing changes: never refused
    assert check_staff_dates(t, joined_on=date(2026, 1, 5), left_on=date(2026, 11, 15)) == {
        "left_on": ["November 2026 is closed. Its attendance can't change."]}
    assert check_staff_dates(t, joined_on=date(2026, 1, 5), left_on=date(2026, 11, 30)) == {}   # November stays fully employed
    u = make_staff(school, "T-003", joined_on=date(2026, 1, 5), left_on=date(2026, 10, 15))
    assert check_staff_dates(u, joined_on=date(2026, 1, 5), left_on=None) == {
        "left_on": ["November 2026 is closed. Its attendance can't change."]}
```

  - more in `test_staff_services.py`, by givens and asserts:
    - `test_save_day_without_audit_writes_no_entries`: `save_day(..., audit=False)` for one person → 1 mark, `AuditLog` empty.
    - `test_save_day_refuses_future_days_and_closed_months`: givens s marked 2026-11-02 present. Day 2026-12-29 → `RuleError` `^You can't mark a day in the future\.$`. After `close(school, 2026, 11)`, both `entry(s, "late")` and `entry(s, None)` on 2026-11-02 → `exc.value.message == "November 2026 is closed. Its attendance can't change."`; the mark is still `present`.
    - `test_employment_bounds_are_inclusive`: joined 2026-12-01, left 2026-12-21 → saving on both days works (2 marks).
    - `test_inactive_person_existing_mark_can_be_corrected_or_cleared`: inactive s marked 2026-12-21 → `save(entry(s, "late")) == 1`, then `save(entry(s, None)) == 1`.
    - `test_close_month_rules_and_audit`: `close_month(..., 2026, 12)` → `^You can close a month on its last day or later\.$`; `(..., 2026, 11)` with no marks → `^Nothing is marked in this month yet\.$`; after `mark(s, 2026-11-30)` → the row has `(school, 2026, 11, school_admin)` and the audit `changes == {"year": [None, 2026], "month": [None, 11]}`; again → `^This month is already closed\.$`; month 13 → `ValueError`.
    - `test_close_on_the_last_day_and_locks_the_school_row`: today 2026-12-31, a mark on 2026-12-31 → closing December works, and the captured queries include `FOR UPDATE` on `schools_school`.
    - `test_link_and_unlink`: link u (t1@demo.test) → audit `{"user": [None, "t1@demo.test"]}`; linking another login to the same record → `^Unlink the current login first\.$`; linking u to a second record → `^This login is already linked to another staff member\.$`; unlink → audit `{"user": ["t1@demo.test", None]}`; unlink again → `^This staff member has no linked login\.$`; the record still exists with `user=None`.
    - `test_link_race_is_refused_by_the_database` (M-15): givens record A linked to u directly; monkeypatch the service's "linked elsewhere" pre-check to report nothing (e.g. wrap `StaffMember.objects.filter` so `.exists()` is `False` for the `user=` lookup) → linking u to record B → `RuleError` `ACCOUNT_TAKEN`; B stays unlinked.
  - `test_staff_selectors.py`, by givens and asserts:
    - `test_staff_for_user`: an inactive record linked to `linked` → `staff_for_user(linked) == s`; a free login → `None`; `User.objects.create_superuser("su@x.test", "Su", password="x")` → `None`.
    - `test_active_staff_on_dates`: givens Aye (joined 2026-01-05), Zaw (joined 2026-12-29), Bo (left 2026-12-28), Old (left 2026-12-27), Off (inactive), another school's record → names `active_staff(school) == ["Aye", "Bo"]`; `active_staff(school, date(2026, 12, 27)) == ["Aye", "Bo", "Old"]`.
    - `test_month_helpers_are_none_while_open_and_count_when_closed`: s marked Nov 2 present, 3 late, 4 absent, 5 leave, 6 present; another school closes November → `month_is_closed(school, 2026, 11)` is `False` and both month helpers return `None`; after `close(school, 2026, 11)` → `staff_attendance_month(s, 2026, 11) == {"present": 2, "late": 1, "absent": 1, "leave": 1, "marked": 5}`.
    - `test_all_staff_lists_employed_or_marked_people_in_one_query`: givens Aye (marked Nov 2), Bo (never marked), Cho (inactive, left 2026-11-03, marked Nov 3 absent), Late (joined 2026-12-01), Early (left 2026-10-31), another school's marked record; November closed → inside `django_assert_max_num_queries(2)`, `[(s.full_name, c) for s, c in result] == [("Aye", {**zeros, "present": 1, "marked": 1}), ("Bo", zeros), ("Cho", {**zeros, "absent": 1, "marked": 1})]`.
    - `test_closed_month_list_gains_a_back_dated_zero_row` (I-7): givens Aye marked Nov 2, November closed → names `["Aye"]`; then `make_staff(school, "S-009", "Zin", joined_on=date(2020, 1, 6))` → `[(s.full_name, c) for s, c in all_staff_attendance_month(school, 2026, 11)] == [("Aye", {**zeros, "present": 1, "marked": 1}), ("Zin", zeros)]` (Aye's figures unchanged).
    - `test_closed_months_and_attendance_for_staff`: closes 2026-10, 2026-11, 2025-12 (and another school's 2026-09) → `closed_months(school) == [(2026, 11), (2026, 10), (2025, 12)]`; marks Dec 2, 3, 4 → `attendance_for_staff(s)` days `[4, 3, 2]`; with `start=end=2026-12-03` → `[3]`.
    - `test_month_outside_1_to_12_is_a_value_error` (parametrized): `month_is_closed(…, 2026, 13)`, `staff_attendance_month(s, 2026, 0)`, `all_staff_attendance_month(…, 2026, 13)`, `month_bounds(2026, 13)` → `ValueError`.
- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_staff "$PY" -m pytest tests/test_staff_models.py tests/test_staff_services.py tests/test_staff_selectors.py -q`. Expected: ImportError (`apps.staff` doesn't exist).
- [ ] **Step 3: Implement** the app, the models, `makemigrations staff`, the Django admin, the `AuditAction` block, `services.py` and `selectors.py`.
- [ ] **Step 4: Run the tests and the checks** (all four backend checks, `POSTGRES_DB=zeeqwat_staff`). Expected: all pass.
- [ ] **Step 5: Commit.**

```bash
git add backend/apps/staff/__init__.py backend/apps/staff/apps.py backend/apps/staff/models.py backend/apps/staff/admin.py \
  backend/apps/staff/services.py backend/apps/staff/selectors.py backend/apps/staff/migrations/__init__.py \
  backend/apps/staff/migrations/0001_initial.py backend/config/settings.py backend/apps/audit/models.py \
  backend/tests/staff_factories.py backend/tests/test_staff_models.py backend/tests/test_staff_services.py \
  backend/tests/test_staff_selectors.py
git commit -m "admin: staff app with records, attendance, month closing services and read helpers" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Staff records API

**Files:**
- Create: `backend/apps/staff/serializers.py`, `backend/apps/staff/api.py`, `backend/apps/staff/urls.py`
- Modify: `backend/config/urls.py` (the one include line)
- Test: `backend/tests/test_staff_api.py`

**Interfaces:**
- Consumes: Task 1 (`StaffMember`, `services.*`, `STAFF_LOGIN_ROLES`, messages); `AuditedSchoolViewSet`, `SchoolScopedSerializer`, `SchoolScopedFieldsMixin`, `RuleError`; `get_client_ip`.
- Produces, `serializers.py`:
  - `StaffLoginSerializer` (on `User`): `id, email, full_name, role, is_active`, read-only.
  - `StaffAccountOptionSerializer`: `id, full_name, email, phone, role`, read-only.
  - `StaffMemberSerializer(SchoolScopedSerializer)`: contract fields; `status` a method field (`obj.status_on(timezone.localdate())`) annotated `OpenApiTypes.STR` (I-3). `user` is writable on **create** only: `get_fields()` swaps in `StaffLoginSerializer(read_only=True)` when `self.instance` is set; on create it is a nullable `PrimaryKeyRelatedField` scoped by `school_querysets` to `User(school=school, role__in=STAFF_LOGIN_ROLES, is_active=True)`, rendered with `StaffLoginSerializer` in `to_representation`. `validate()`: staff-code uniqueness in the school (exact, trimmed) → `staff_code: [STAFF_CODE_TAKEN.format(code=…)]`; phone regex → `phone: [PHONE_INVALID]`; `left_on < joined_on` (stored values on PATCH) → `left_on: [LEFT_BEFORE_JOINED]`; on create, a `user` already linked → `user: [ACCOUNT_TAKEN]`.
  - `StaffLinkSerializer(SchoolScopedFieldsMixin, Serializer)`: `user` scoped like the create field.
- Produces, `api.py`: `StaffMemberViewSet(AuditedSchoolViewSet)`, `queryset = StaffMember.objects.select_related("user")`, `audit_name = "staff"`, `audit_fields` as in the contract.
  - `get_queryset`: the contract filters, each unknown value → `ValidationError({param: [message]})`; order `full_name, staff_code, id`; default pagination (20).
  - `before_save(serializer)`: `services.lock_school(...)`; stash the code for R2; on update, `services.check_staff_dates(instance, joined_on=…, left_on=…)` with the sent-or-stored values, raising `serializers.ValidationError(errors)` when not empty.
  - `perform_create`: pop `user`; in one `transaction.atomic()`, `super().perform_create(serializer)`, then, if a user was sent, `serializer.instance = services.link_account(...)` (R5, M-5: the 201 body shows the linked login).
  - `perform_destroy`: lock the school row in an outer atomic block, then `super().perform_destroy(instance)`.
  - `_integrity_rule_error`: R2.
  - actions `link-account` (POST; `get_object()` before reading the body), `unlink-account` (POST), `account-options` (GET, `detail=False`, `pagination_class=None`), each with `extend_schema`.
- Produces, `urls.py`: `router = SimpleRouter(); router.register("staff", StaffMemberViewSet, basename="admin-staff")`; `urlpatterns = [*router.urls]`.

- [ ] **Step 1: Write the failing tests** in `test_staff_api.py`. `STAFF = "/api/admin/staff/"`; `BODY = {"staff_code": "S-001", "full_name": "U Aung Naing", "name_my": "ဦးအောင်နိုင်", "position": "Driver", "position_my": "ယာဉ်မောင်း", "staff_type": "non_teaching", "joined_on": "2024-06-03", "phone": "09 400 000 011"}`; `post(**kw)` posts `{**BODY, **kw}`.

```python
def test_create_staff_with_defaults_is_audited(admin_client):
    r = admin_client.post(STAFF, BODY, format="json")
    assert r.status_code == 201 and set(r.data) == {"id", "staff_code", "full_name", "name_my", "position", "position_my", "staff_type",
        "joined_on", "left_on", "phone", "email", "address", "is_active", "status", "user", "created_at"}
    assert {k: r.data[k] for k in ("left_on", "email", "address", "is_active", "status", "user")} == {
        "left_on": None, "email": "", "address": "", "is_active": True, "status": "active", "user": None}
    assert AuditLog.objects.get(action="staff.created").changes["joined_on"] == [None, "2024-06-03"]

def test_staff_validation(admin_client, other_school):
    make_staff(other_school, "S-001")                                                    # same code elsewhere is fine
    assert post().status_code == 201
    assert post(staff_code=" S-001 ").data == {"staff_code": ["Staff code S-001 is already used."]}
    assert post(staff_code="S-002", phone="09 ၄၀၀").data == {"phone": ["Use digits, spaces, + and - only."]}
    assert post(staff_code="S-003", phone="+-").data == {"phone": ["Use digits, spaces, + and - only."]}
    assert post(staff_code="S-004", phone="+95 9-400 011").status_code == 201
    assert post(staff_code="S-005", left_on="2024-06-02").data == {"left_on": ["The leaving date can't be before the joined date."]}
    assert "staff_code" in post(staff_code="X" * 21).data and "email" in post(staff_code="S-006", email="nope").data
    assert "phone" in admin_client.post(STAFF, {k: v for k, v in BODY.items() if k != "phone"}, format="json").data

def test_dates_cannot_cut_off_marks_or_move_into_a_closed_month(admin_client, school):
    s = make_staff(school, joined_on=date(2026, 1, 5)); mark(s, date(2026, 11, 3))
    patch = lambda **kw: admin_client.patch(f"{STAFF}{s.id}/", kw, format="json")
    assert patch(joined_on="2026-11-04").data == {"joined_on": ["The joined date can't be after this person's first attendance mark (2026-11-03)."]}
    assert patch(left_on="2026-11-02").data == {"left_on": ["The leaving date can't be before this person's last attendance mark (2026-11-03)."]}
    close(school, 2026, 11)
    assert patch(phone="09 1").status_code == 200                                          # an edit that keeps left_on empty
    assert patch(is_active=False).status_code == 200
    assert patch(left_on="2026-11-20").data == {"left_on": ["November 2026 is closed. Its attendance can't change."]}
    assert patch(left_on="2026-12-20").status_code == 200
    assert post(joined_on="2020-01-06").status_code == 201                                  # R7: a create isn't checked
```

  - more in `test_staff_api.py`, by givens and asserts:
    - `test_staff_code_race_returns_400_detail`: givens S-001 exists; `StaffMemberSerializer.validate` monkeypatched to `lambda self, attrs: attrs` → `post()` → `400 {"detail": "Staff code S-001 is already used."}`, one record, no `staff.created`.
    - `test_list_search_filters_status_and_order`: givens T-001 "Zaw Lin" (Science teacher, linked faculty login), S-001 "Aung Naing" (non_teaching, Driver, phone "09 777 000", `name_my` "အောင်နိုင်"), S-002 "Mya Sein" (left 2026-12-27), S-003 "Hla Hla" (left 2026-12-28), S-004 "Thein Win" (inactive); S-* are non_teaching. Asserts: no filter → `["Aung Naing", "Hla Hla", "Mya Sein", "Thein Win", "Zaw Lin"]`; `status=active` → `["Aung Naing", "Hla Hla", "Zaw Lin"]`; `status=left` → `["Mya Sein"]`; `status=inactive` → `["Thein Win"]`; `staff_type=teaching` and `login=linked` → `["Zaw Lin"]`; `login=none` → 4 rows; `search=driver`, `search=777`, `search=s-001`, `search=အောင်` → `["Aung Naing"]`; `search=Mya` → status `["left"]`; `status=gone` → `{"status": ["Choose one of: active, left, inactive."]}`; `staff_type=x` → `{"staff_type": ["Choose one of: teaching, non_teaching."]}`; `login=x` → `{"login": ["Choose one of: linked, none."]}`.
    - `test_list_pages_hold_20`: 21 records → `(count, len(results)) == (21, 20)`.
    - `test_create_with_user_links_it_in_the_same_transaction`: u = faculty "Daw Hnin Wai" → `post(user=u.id).data["user"] == {"id": u.id, "email": "t1@demo.test", "full_name": "Daw Hnin Wai", "role": "faculty", "is_active": True}`; audit actions in order `["staff.created", "staff.account_linked"]`; `post(staff_code="S-002", user=u.id).data == {"user": ["This login is already linked to another staff member."]}`.
    - `test_create_with_each_staff_role` (faculty, finance, school_admin) → 201.
    - `test_refuses_other_logins` (I-8b), parametrized over `way` in `("create", "link")` × `kind` in `("other_school", "student", "parent", "inactive")`: create posts `user`; link posts `link-account/` `{"user": id}` on an existing record → 400 with `user` in the body; no new record (create) / the record stays unlinked (link).
    - `test_update_is_a_diff_user_is_read_only_and_noop_writes_nothing`: a linked record; PATCH `{"position": "Head teacher", "user": None}` → 200, the login kept, `changes == {"position": ["Teacher", "Head teacher"]}`; the same PATCH again writes no second `staff.updated`.
    - `test_staff_edit_locks_the_school_row`: a PATCH's captured queries include `FOR UPDATE` on `schools_school`.
    - `test_link_unlink_and_account_options`: givens Aye (faculty, linked), Bo (finance, phone "09 111 222" set with `.update()`), Cho (school_admin), Dee (inactive faculty), Ei (parent), Xan (another school) → option names `["Bo", "Cho", "Demo Admin"]` (the signed-in admin is a school_admin login too); `options[0] == {"id": bo.id, "full_name": "Bo", "email": "b@demo.test", "phone": "09 111 222", "role": "finance"}`; linking Bo to S-001 → `user.role == "finance"`; unlinking → `user is None` and the record exists.
    - `test_a_login_whose_role_changed_keeps_its_link`: the linked user's role updated to parent → the row's `user.role == "parent"`.
    - `test_delete_with_marks_is_blocked_and_without_is_audited`: two marks → `{"detail": "Can't delete this staff member. It is still used by: staff attendance (2).", "used_by": {"staffattendance": 2}}`, no `staff.deleted`; a mark-less record → 204 and a `staff.deleted` entry.
    - `test_other_school_staff_is_404`: GET, PATCH, DELETE, `link-account/`, `unlink-account/` on another school's record → 404; its `full_name` is still "Daw Hnin Wai".
    - `test_signed_out_401_and_other_roles_403`: `staff/` and `staff/account-options/` × finance, faculty, student, parent → 401 signed out, 403 signed in.
    - `test_scoped_serializer_without_a_request_has_empty_querysets`: with one faculty user, `StaffMemberSerializer().fields["user"].queryset.count() == 0`.
- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_staff "$PY" -m pytest tests/test_staff_api.py -q`. Expected: FAIL (404s / ImportError).
- [ ] **Step 3: Implement** the serializers, the viewset, `apps/staff/urls.py` and the `config/urls.py` line.
- [ ] **Step 4: Run the tests and the checks** (all four backend checks). Expected: all pass, including the schema test.
- [ ] **Step 5: Commit.**

```bash
git add backend/apps/staff/serializers.py backend/apps/staff/api.py backend/apps/staff/urls.py backend/config/urls.py \
  backend/tests/test_staff_api.py
git commit -m "admin: staff records API with login linking and account options" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Staff attendance API (day sheet, month view, close)

**Files:**
- Create: `backend/apps/staff/sheets.py`
- Modify: `backend/apps/staff/serializers.py`, `backend/apps/staff/api.py`, `backend/apps/staff/urls.py`
- Test: `backend/tests/test_staff_attendance_api.py`

**Interfaces:**
- Consumes: Task 1 (`services.save_day`, `services.close_month`, `MarkEntry`, `FUTURE_DAY`, `staff_with_month_counts`, `month_bounds`, `active_staff`); Task 2's `urls.py`.
- Produces, `sheets.py` (dataclasses the serializers render):
  - `DayRow(staff: StaffMember, mark: StaffAttendance | None)`; `DaySheet(date: date, month_closed: bool, rows: list[DayRow])`; `day_sheet(school, day: date) -> DaySheet`. Rows: `active_staff(school, day)` ∪ the staff marked that day (`select_related("marked_by")`), sorted by `(staff_type != "teaching", full_name, staff_code, id)`.
  - `MonthRow(staff, present, late, absent, leave, marked, gaps)`; `MonthView(year, month, close: AttendanceMonthClose | None, can_close: bool, school_days_marked: int, rows: list[MonthRow])`; `month_view(school, year: int, month: int) -> MonthView`. Rows from `staff_with_month_counts`, teaching first then by name; `gaps` and `can_close` as in the contract.
- Produces, `serializers.py`: `StaffBriefSerializer`, `PersonRefSerializer`, `DayRowSerializer` (`status` a nullable read-only `CharField`, I-3), `DaySheetSerializer`, `MonthRowSerializer`, `MonthViewSerializer`; `DayQuerySerializer(date: DateField(required=False))`; `SchoolStaffField` (R11: `SchoolStaffField(queryset=StaffMember.objects.none())`, `get_queryset()` → `StaffMember.objects.filter(school=<request user's school>)`, `.none()` without one); `DayEntrySerializer(staff: SchoolStaffField, status: ChoiceField(MarkStatus.choices, allow_null=True), note: CharField(max_length=200, allow_blank=True, required=False, default=""))`; `DaySaveSerializer(date: DateField, entries: DayEntrySerializer(many=True, max_length=500))`; `MonthQuerySerializer(year: IntegerField(min_value=2000, max_value=2100), month: IntegerField(min_value=1, max_value=12))` (required on close, optional on GET).
- Produces, `api.py`: `StaffDayView`, `StaffMonthView`, `StaffMonthCloseView`, each `RuleErrorMixin` + `APIView`, `permission_classes = [IsSchoolAdmin]`, `extend_schema` on every method.
  - `StaffDayView.get`: date from the query (default today); future → `ValidationError({"date": [FUTURE_DAY]})` (R8); `DaySheetSerializer(day_sheet(...))`.
  - `StaffDayView.put`: `DaySaveSerializer` → `services.save_day(actor=request.user, school=request.user.school, day=…, entries=[MarkEntry(...)], ip=get_client_ip(request))` → the fresh sheet.
  - `StaffMonthView.get`: year and month default to today's; `MonthViewSerializer(month_view(...))`.
  - `StaffMonthCloseView.post`: `services.close_month(...)` → the month view.
- Produces, `urls.py`: `staff-attendance/day/` (`admin-staff-day`), `staff-attendance/month/` (`admin-staff-month`), `staff-attendance/month/close/` (`admin-staff-month-close`).

- [ ] **Step 1: Write the failing tests** in `test_staff_attendance_api.py`. `DAY`, `MONTH`, `CLOSE` are the three paths; `put(body)` sends `PUT DAY`.

```python
def test_put_day_refusals(admin_client, school, other_school):
    s = make_staff(school, "T-001", "Aye Aye"); off = make_staff(school, "S-001", "Off", is_active=False)
    assert put({"date": "2026-12-29", "entries": [{"staff": s.id, "status": "present"}]}).data == {"detail": "You can't mark a day in the future."}
    mark(s, date(2026, 11, 2)); close(school, 2026, 11)
    for status in ("late", None):
        assert put({"date": "2026-11-02", "entries": [{"staff": s.id, "status": status}]}).data == {
            "detail": "November 2026 is closed. Its attendance can't change."}
    assert StaffAttendance.objects.get(staff=s).status == "present"
    r = put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "present"}, {"staff": make_staff(other_school).id, "status": "present"}]})
    assert r.status_code == 400 and r.data["entries"][0] == {} and "staff" in r.data["entries"][1]
    r = put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "present"}, {"staff": off.id, "status": "present"}]})
    assert r.data == {"detail": "Nothing was saved. Fix the marked rows and try again.", "rows": {str(off.id): "Off is inactive. Reactivate them to mark a new day."}}
    assert "entries" in put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "away"}]}).data
    assert "entries" in put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "late", "note": "x" * 201}]}).data
    assert "entries" in put({"date": "2026-12-28", "entries": [{"staff": s.id, "status": "late"}] * 501}).data
    assert not StaffAttendance.objects.filter(date=date(2026, 12, 28)).exists()

def test_month_view_counts_gaps_and_can_close(admin_client, school):
    a = make_staff(school, "T-001", "Aye Aye"); b = make_staff(school, "S-001", "Bo", staff_type="non_teaching", joined_on=date(2026, 11, 4))
    for d, status in [(2, "present"), (3, "late"), (4, "present"), (5, "leave")]: mark(a, date(2026, 11, d), status)
    mark(b, date(2026, 11, 5), "absent")
    r = admin_client.get(f"{MONTH}?year=2026&month=11").data
    assert {k: r[k] for k in ("year", "month", "closed", "closed_at", "closed_by", "can_close", "school_days_marked")} == {
        "year": 2026, "month": 11, "closed": False, "closed_at": None, "closed_by": None, "can_close": True, "school_days_marked": 4}
    assert [(x["staff"]["full_name"], x["present"], x["late"], x["absent"], x["leave"], x["marked"], x["gaps"]) for x in r["rows"]] == [
        ("Aye Aye", 2, 1, 0, 1, 4, 0), ("Bo", 0, 0, 1, 0, 1, 1)]             # Bo was on staff on 4 and 5 Nov, marked on one
    now = admin_client.get(MONTH).data
    assert (now["year"], now["month"], now["can_close"], now["school_days_marked"]) == (2026, 12, False, 0)
    assert [x["marked"] for x in now["rows"]] == [0, 0]                       # employed people show with zeros
```

  - more in `test_staff_attendance_api.py`, by givens and asserts:
    - `test_day_sheet_defaults_to_today_and_lists_teaching_staff_first`: givens S-001 "Aung Naing" (non_teaching), T-002 "Zaw Lin", T-001 "Aye Aye", S-002 "Later" (joined 2026-12-29), S-003 "Off" (inactive) → `(date, month_closed) == ("2026-12-28", False)`; names `["Aye Aye", "Zaw Lin", "Aung Naing"]`; `rows[0] == {"staff": {"id": aye.id, "staff_code": "T-001", "full_name": "Aye Aye", "name_my": "", "position": "Teacher", "position_my": "", "staff_type": "teaching", "is_active": True}, "status": None, "note": "", "marked_by": None, "updated_at": None}`.
    - `test_day_sheet_keeps_marked_people_who_are_no_longer_active`: Off (inactive, left 2026-12-22) marked 2026-12-21 late by the admin → `GET ?date=2026-12-21` row 0 has `("Off", False, "late", {"id": school_admin.id, "full_name": "Demo Admin"})` for name, `is_active`, status, `marked_by`.
    - `test_day_query_errors`: `?date=2026-12-29` → `{"date": ["You can't mark a day in the future."]}`; `?date=28-12-2026` → `date` in the body.
    - `test_put_day_saves_and_returns_the_fresh_sheet`: a (T-001 "Aye Aye"), b (S-001 "Bo") → PUT present / absent with note " Flat tyre " → 200, rows `[("present", ""), ("absent", "Flat tyre")]`, `rows[1]["marked_by"]["full_name"] == "Demo Admin"`, 2 `staff_attendance.created`; PUT a present (unchanged) and b `null` → statuses `["present", None]` and one `staff_attendance.deleted`.
    - `test_month_query_errors`: `month=13` → `month` in the body; `year=abc` → `year`.
    - `test_close_month_endpoint`: s marked 2026-11-02 → `POST {"year": 2026, "month": 11}` → 200, `(closed, can_close) == (True, False)`, `closed_by == {"id": school_admin.id, "full_name": "Demo Admin"}`, `closed_at` set; again → `{"detail": "This month is already closed."}`; December → `{"detail": "You can close a month on its last day or later."}`; October → `{"detail": "Nothing is marked in this month yet."}`; `GET DAY?date=2026-11-02` → `month_closed` true; `{"year": 2026}` → `month` in the body.
    - `test_attendance_never_crosses_schools`: another school's record marked 2026-11-02 and November closed there → my November `(closed, school_days_marked, rows) == (False, 0, [])`; my day sheet for 2026-11-02 has no rows.
    - `test_signed_out_401_and_other_roles_403`: (GET DAY, PUT DAY, GET MONTH, POST CLOSE) × finance, faculty, student, parent → 401 signed out, 403 signed in.
- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_staff "$PY" -m pytest tests/test_staff_attendance_api.py -q`. Expected: FAIL (404).
- [ ] **Step 3: Implement** `sheets.py`, the serializers, the three views and the paths.
- [ ] **Step 4: Run the tests and the checks** (all four backend checks). Expected: all pass, including the schema test with no enum or `PrimaryKeyRelatedField` warning.
- [ ] **Step 5: Commit.**

```bash
git add backend/apps/staff/sheets.py backend/apps/staff/serializers.py backend/apps/staff/api.py backend/apps/staff/urls.py \
  backend/tests/test_staff_attendance_api.py
git commit -m "admin: staff attendance API (day sheet, month view, close month)" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Demo staff data and team guide §7c

Runs next to Task 2 or 3: use `POSTGRES_DB=zeeqwat_staff2`.

**Files:**
- Create: `backend/apps/accounts/management/commands/_demo_staff.py`
- Modify: `backend/apps/accounts/management/commands/seed_demo.py` (one import, one call), `docs/team-guide.md` (new §7c)
- Test: `backend/tests/test_seed_staff.py`

**Interfaces:**
- Consumes: Task 1 (`StaffMember`, `services.save_day`, `services.close_month`, `MarkEntry`, `month_is_closed`, `month_bounds`); `User`, `School`.
- Produces `seed_staff(demo: School, north: School, *, stdout) -> None` in `_demo_staff.py`:
  - Runs in its own `transaction.atomic()`; an `IntegrityError` or `RuleError` becomes `CommandError("The demo accounts and passwords were refreshed, but the staff demo data could not be: …")`.
  - **Staff, Demo Private School** (matched by `(school, staff_code)`; name, Burmese name, position, Burmese position, type, phone, address and `is_active=True` refreshed; `joined_on` and `left_on` set **on create only**, R13; every Burmese value marked `# Burmese: native review pending`; phones `09 400 000 0NN`):

    | Code | Name / Burmese | Position / Burmese | Type | Joined | Login |
    |---|---|---|---|---|---|
    | T-001 | Daw Hnin Wai / ဒေါ်နှင်းဝေ | Myanmar teacher / မြန်မာစာ ဆရာမ | teaching | 2019-06-03 | teacher1@ |
    | T-002 | U Min Thu / ဦးမင်းသူ | English teacher / အင်္ဂလိပ်စာ ဆရာ | teaching | 2020-06-01 | teacher2@ |
    | T-003 | Daw Ei Phyu / ဒေါ်အိဖြူ | Mathematics teacher / သင်္ချာ ဆရာမ | teaching | 2022-06-01 | teacher3@ |
    | T-004 | U Zaw Lin / ဦးဇော်လင်း | Science teacher / သိပ္ပံ ဆရာ | teaching | 2024-06-03 | teacher4@ |
    | T-005 | Daw Khin Myat / ဒေါ်ခင်မြတ် | Art teacher (part-time) / အနုပညာ ဆရာမ (အချိန်ပိုင်း) | teaching | 2023-01-09 | none |
    | F-001 | U Kyaw Zin / ဦးကျော်ဇင် | Finance clerk / ငွေစာရင်း စာရေး | non_teaching | 2021-04-01 | finance@ |
    | F-002 | U Kyaw Kyaw / ဦးကျော်ကျော် | Finance manager / ငွေစာရင်း မန်နေဂျာ | non_teaching | 2020-04-01 | manager@ (**only when that login exists**) |
    | F-003 | Ma Su / မစု | Cashier / ငွေကိုင် | non_teaching | 2022-04-01 | cashier@ (**only when that login exists**) |
    | S-001 | U Aung Naing / ဦးအောင်နိုင် | Driver / ယာဉ်မောင်း | non_teaching | 2019-06-03 | none |
    | S-002 | Daw Mya Sein / ဒေါ်မြစိန် | Cleaner / သန့်ရှင်းရေး ဝန်ထမ်း | non_teaching | 2021-01-04 | none |
    | S-003 | U Thein Win / ဦးသိန်းဝင်း | Security guard / လုံခြုံရေး ဝန်ထမ်း | non_teaching | 2020-01-06 | none |
    | S-004 | Ma Hla Hla / မလှလှ | Cleaner / သန့်ရှင်းရေး ဝန်ထမ်း | non_teaching | 2021-08-02, `left_on` = the last day of the month before last | none |

    T-001 also gets the address "No. 12, Sample Road, Yangon". Emails are `…@demo.zeeqwat.test`. **Linking (M-6):** set `user` directly on create or refresh (not `link_account`, which always audits), only when the record has none **and** `StaffMember.objects.filter(user=login)` is empty. `seed_bulk` accounts never get records.
  - **North Demo School:** `N-001` "U Tun Lin" (Driver) and `N-002` "Daw Aye Mya" (Cleaner), non-teaching, no logins, joined 2022-06-01, no attendance. **E2E Test School:** nothing.
  - **Attendance** (Demo Private School only), as `admin@demo.zeeqwat.test`, through `services.save_day(..., audit=False)` and `services.close_month(..., audit=False)` (R6). Only the **seeded** Demo staff are marked; records an admin added are left alone.
    - The **previous month** (the month before today's), when it **isn't closed**: every Monday–Friday, for each seeded person `employed_on` that day and active, only where no mark exists. Status `present`, except these fixed exceptions by staff code and the day's 0-based index among the month's weekdays: `("T-002", 3, "late")`, `("T-004", 7, "absent")`, `("S-001", 10, "leave")`, `("S-002", 10, "leave")`, `("F-001", 14, "late")`, `("S-003", 18, "absent")`. Then close it if it has marks and isn't closed.
    - The **current month**, when it isn't closed: Monday–Friday from the 1st to **yesterday** (none when today is the 1st), only where no mark exists; present except `("T-003", 2, "late")` and `("S-001", 5, "late")` (indexes past yesterday are skipped). Left open. Today stays unmarked.
    - A closed month is never touched.
  - Writes one summary line to `stdout`: `Staff: demo {n} records ({linked} linked), {Month YYYY} closed; north 2 records.` (`n` and `linked` count the seeded Demo records; the month is the previous month) and, when `manager@` or `cashier@` has no record, a second line: `manager@ and cashier@ (from seed_finance) get staff records the next time seed_demo runs.`
- Produces, in `seed_demo.py`: `from ._demo_staff import seed_staff` and, after the academic `try`/`except` block, `seed_staff(demo, north, stdout=self.stdout)`.

- [ ] **Step 1: Write the failing tests** in `test_seed_staff.py`. `seed(at)` runs `call_command("seed_demo", stdout=out)` inside `freeze_time(at)` and returns the output; every test sets `settings.DEBUG = True`. `MON = "2026-12-28 10:00:00+06:30"` (a Monday: November has 21 weekdays, 1–27 December has 19). Nine seeded Demo staff are active and employed in both months (T-001–T-005, F-001, S-001–S-003). Asserts per test:
  - `test_seed_staff_records_and_links` (`MON`):
    - Demo codes sorted `["F-001", "S-001", "S-002", "S-003", "S-004", "T-001", "T-002", "T-003", "T-004", "T-005"]`; `staff_for_user(teacher3@)` is T-003 and `staff_for_user(finance@)` is F-001; 5 linked records.
    - T-005: `(staff_type, user, name_my) == ("teaching", None, "ဒေါ်ခင်မြတ်")`; S-004 `left_on == date(2026, 10, 31)`.
    - North `values_list("staff_code", "staff_type", "user")` (by name) `== [("N-002", "non_teaching", None), ("N-001", "non_teaching", None)]`; no North marks; no E2E records.
  - `test_seed_closes_the_previous_month_and_leaves_this_one_open` (`MON`):
    - November: `9 * 21` marks, closed, `closed_by.email == "admin@demo.zeeqwat.test"`, status counts `{"present": 183, "late": 2, "absent": 2, "leave": 2}`, none for S-004.
    - December: `9 * 19` marks, 2 late, open; none on 2026-12-28; no mark anywhere on `date__week_day__in=[1, 7]`.
    - No `AuditLog` row with an action starting `staff`.
  - `test_seed_on_the_first_of_a_month` (`"2027-01-01 10:00:00+06:30"`, a Friday): December closed with `9 * 23` marks; no 2027 marks; January open; S-004 `left_on == date(2026, 11, 30)`.
  - `test_seed_on_a_weekend` (M-15, `"2026-12-27 10:00:00+06:30"`, a Sunday): December has `9 * 19` marks (1–26 weekdays only), none on 2026-12-26 or 2026-12-27; November closed.
  - `test_seed_is_idempotent_and_keeps_admin_changes` (`MON`, then `"2026-12-28 15:00:00+06:30"`): between runs, delete T-001's 2026-11-02 mark, set T-001's 2026-12-01 mark to `absent`, delete T-002's 2026-12-02 mark, note `closed_at`. After the second run: still 10 Demo records and one close row; November `9 * 21 - 1` marks; T-001 on 2026-12-01 is `absent`; T-002's 2026-12-02 mark is back; `closed_at` unchanged; S-004 `left_on` still 2026-10-31.
  - `test_finance_office_logins_get_records_once_they_exist`: after `seed(MON)`, create `manager@demo.zeeqwat.test` (finance, Demo) and seed again → `staff_for_user(manager)` is F-002, no F-003; F-002 has 0 November marks and 19 December marks; the output contains `manager@ and cashier@ (from seed_finance) get staff records the next time seed_demo runs.`
  - `test_seed_links_only_free_logins`: after `seed(MON)`, unlink T-001 and create `X-001` linked to teacher1 directly; seed again → T-001 still has no user and `staff_for_user(teacher1)` is X-001.
  - `test_seed_prints_the_staff_summary`: `seed(MON)` contains `Staff: demo 10 records (5 linked), November 2026 closed; north 2 records.`
- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_staff2 "$PY" -m pytest tests/test_seed_staff.py -q`. Expected: FAIL (no staff records).
- [ ] **Step 3: Implement** `_demo_staff.py` and the two `seed_demo.py` lines.
- [ ] **Step 4: Write team guide §7c "Staff data: use the helpers"**, directly before `## 8. Tests`, in the style of §7a:
  - Admin owns staff records and staff attendance; read them **only through `apps.staff.selectors`**; ask the Admin owner for a new helper rather than querying `staff` tables.
  - A table of every helper (signature and one-line meaning): `staff_for_user`, `active_staff`, `staff_attendance_month`, `all_staff_attendance_month`, `month_is_closed`, `closed_months`, `attendance_for_staff`. Every helper filters by school; "today" is `timezone.localdate()`; counts are `{"present", "late", "absent", "leave", "marked"}` (`marked` is their sum; days at work = `present + late`); a month outside 1–12 raises `ValueError`; a closed month's marks can't change, and it can't be reopened in this slice. (`staff_with_month_counts` is for the admin screens and isn't listed.)
  - A short example (`all_staff_attendance_month(school, 2026, 11)` → `None` while open).
  - Employment dates: `joined_on ≤ D ≤ left_on`, an empty `left_on` meaning no end; `left_on` is the last working day; leaving and deactivating are separate; `active_staff(on_date=…)` still requires `is_active`; month counts include people deactivated since.
  - **Finance note:** pay only from `all_staff_attendance_month` (or `staff_attendance_month`); treat `None` as "not ready"; decide how `leave` is paid until leave types exist; point salary rows at `StaffMember` with `on_delete=PROTECT`. **A closed month's list can still gain a person with all-zero counts (a record created later with an earlier joined date) or lose one (a record with no marks that was deleted); existing people's figures never change. Pay only people with `marked > 0`, or snapshot the list when you pay.**
  - **Faculty note:** Profile maps from `staff_for_user(request.user)`: `name.en`/`name.my` from `full_name`/`name_my`, `status` active/inactive from `is_active`, `joined_on`, `phone`, `email`, `address`; a teacher without a record sees "Ask the school office to add your staff record"; the Leave page's attendance comes from `attendance_for_staff(record)` with `checked_in` staying `null`; label a month "not final yet" with `month_is_closed`. Status values are `present | late | absent | leave`, as in Chan's stand-in.
  - Later tables that point at `StaffMember` use `PROTECT`. Phone and address are for office staff only.
- [ ] **Step 5: Run the full backend suite and the checks** (all four, `POSTGRES_DB=zeeqwat_staff2`). Expected: all pass, including the existing `test_seed_demo.py` and `test_seed_bulk.py`.
- [ ] **Step 6: Commit.**

```bash
git add backend/apps/accounts/management/commands/_demo_staff.py backend/apps/accounts/management/commands/seed_demo.py \
  backend/tests/test_seed_staff.py docs/team-guide.md
git commit -m "admin: staff demo data and team guide helpers for staff records" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

# Track B: Frontend

Track B builds against the API contract above with mocked `fetch`, never against Track A's code. Manual checks happen in Task 8.

### Task 5: Foundation: types, service hooks, schemas, helpers, all strings, page shell

**Files:**
- Create: `frontend/types/staff.ts`, `frontend/services/staff.ts`, `frontend/lib/staff-forms.ts`, `frontend/lib/staff-helpers.ts`, `frontend/app/admin/faculty/page.tsx`, `frontend/app/admin/faculty/unsaved-guard.tsx`, `frontend/app/admin/faculty/StaffTab.tsx` (stub), `frontend/app/admin/faculty/AttendanceTab.tsx` (stub)
- Modify: `frontend/messages/en.json`, `frontend/messages/my.json`, `frontend/lib/audit-format.ts`, `frontend/lib/audit-format.test.ts` (append the nine actions to the expected list), `frontend/lib/admin-nav.ts`, `frontend/lib/admin-nav.test.ts`, `frontend/e2e/foundation.spec.ts`, `docs/i18n.md`
- Test: `frontend/lib/staff-helpers.test.ts`, `frontend/lib/staff-forms.test.ts`, `frontend/app/admin/faculty/unsaved-guard.test.tsx`, `frontend/app/admin/faculty/page.test.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `ApiError`, `ensureCsrf`, `getCookie`; `Paginated`, `Role` (type-only, `types/api.ts`); `StatusTone` (`components/StatusBadge.tsx`); `useUrlFilters`, `readPage`; `localName`, `listQueryString`; `yangonToday`, `formatDay`, `asLocale`; `Modal`, `Loading`, shadcn `Tabs`.
- Produces, `types/staff.ts`: types mirror the contract shapes one to one: `StaffType`, `StaffStatus` (`"active" | "left" | "inactive"`), `MarkStatus`, `StaffLogin` (`role: Role`), `StaffMember`, `StaffWrite` (`left_on: string | null`, `user?: number | null`), `StaffAccountOption`, `PersonRef`, `StaffBrief`, `DayRow` (`status: MarkStatus | null`), `DaySheet`, `DayEntry`, `MonthRow`, `MonthView`.
- Produces, `services/staff.ts`:
  - `STAFF_KEY = ["staff"] as const`; `STAFF_ATTENDANCE_KEY = ["staff-attendance"] as const`
  - `type StaffListParams = { search?: string; staff_type?: StaffType; status?: StaffStatus; login?: "linked" | "none"; page?: number }`
  - `useStaffList(params)`: key `[...STAFF_KEY, "list", qs]`, GET `/api/admin/staff/${listQueryString(params)}` → `Paginated<StaffMember>`, `placeholderData: keepPreviousData`
  - `useStaffAccountOptions(enabled: boolean)` → `StaffAccountOption[]`
  - `useSaveStaff()`: `{ id?: number; body: StaffWrite }` → POST `/api/admin/staff/` or PATCH `/api/admin/staff/<id>/` (the PATCH body leaves out `user`) → `StaffMember`
  - `useDeleteStaff()`: `id` → DELETE; `useLinkStaffAccount()`: `{ id; user }` → POST `…/<id>/link-account/`; `useUnlinkStaffAccount()`: `id` → POST `…/<id>/unlink-account/`
  - `useStaffDay(date: string)`: key `[...STAFF_ATTENDANCE_KEY, "day", date]`, GET `…/staff-attendance/day/?date=<date>`; `useSaveStaffDay()`: `{ date; entries: DayEntry[] }` → PUT → `DaySheet` (`setQueryData` for that day)
  - `useStaffMonth(year: number, month: number)`: key `[..., "month", year, month]`; `useCloseStaffMonth()`: `{ year; month }` → POST `…/month/close/` → `MonthView` (`setQueryData` for that month)
  - Unsafe requests call `ensureCsrf()` first when there's no `csrftoken` cookie. Every mutation's `onSuccess` invalidates **both** keys.
- Produces, `lib/staff-helpers.ts`:
  - `STAFF_LOGIN_ROLES: readonly Role[] = ["faculty", "finance", "school_admin"]`; `MARK_STATUSES: readonly MarkStatus[] = ["present", "late", "absent", "leave"]`; `MARK_TONES: Record<MarkStatus, StatusTone> = { present: "success", late: "warning", absent: "error", leave: "info" }`
  - `toWesternDigits(text: string): string` (`၀`–`၉` → `0`–`9`)
  - `displayName(s: { full_name: string; name_my: string }, locale: string): string`; `displayPosition(s: { position: string; position_my: string }, locale: string): string` (both through `localName`)
  - `type StaffBadge = "left" | "inactive" | "loginInactive" | "loginRoleChanged"`; `staffBadges(s: Pick<StaffMember, "status" | "user">): StaffBadge[]`: the status badge (none for `active`), then `loginInactive` when `user && !user.is_active`, then `loginRoleChanged` when the login's role isn't in `STAFF_LOGIN_ROLES`
  - `type Staged = Record<number, { status: MarkStatus | null; note: string }>`; `effective(row: DayRow, staged: Staged)`: the staged state, else the saved one
  - `toggleStatus(current: MarkStatus | null, tapped: MarkStatus): MarkStatus | null` (tapping the chosen one clears it). **Clearing a mark also clears its staged note** (the Day view sets `note: ""` with `status: null`), because the API refuses a note without a status.
  - `markRestPresent(rows: DayRow[], staged: Staged): Staged`: every row whose effective status is `null` gets `present`, keeping its effective note
  - `stagedEntries(rows: DayRow[], staged: Staged): DayEntry[]`: only rows whose effective `{status, note.trim()}` differs from the saved row, in row order
  - `dayCounts(rows: DayRow[], staged: Staged): Record<MarkStatus | "notMarked", number>`
  - `monthOf(day: string): { year: number; month: number }`; `shiftMonth(m, delta: number)`; `monthBounds(year, month): { first: string; last: string }`; `isAfterMonth(a, b): boolean`; `formatMonth(year, month, locale): string` (`Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" })`)
  - `peopleWithGaps(rows: MonthRow[]): number`
  - `type StaffPageFilters = { tab: "" | "attendance"; view: "" | "month"; date: string; year: string; month: string; search: string; type: "" | StaffType; status: "" | "left" | "inactive" | "all"; login: "" | "linked" | "none"; page: number }`; `readStaffPageFilters(params: URLSearchParams): StaffPageFilters`. Defaults stay out of the URL (`tab` staff, `view` day, `status` active → `""`); `date` must match `YYYY-MM-DD`, `year` 4 digits, `month` 1–12; anything else becomes `""`. **Every component of the page uses this one reader** with `useUrlFilters`.
  - `type StaffMessageKey = "staffCodeTaken" | "leftBeforeJoined" | "joinedAfterFirstMark" | "leftBeforeLastMark" | "monthClosed" | "accountTaken" | "unlinkFirst" | "noAccount" | "futureDay" | "rowsRefused" | "alreadyClosed" | "closeTooEarly" | "nothingMarked" | "phone"`; `matchStaffMessage(message: string): { key: StaffMessageKey; values: { code?: string; date?: string; year?: number; month?: number } } | null` (regexes for the four parameterised messages, exact match for the rest, `"Use digits, spaces, + and - only."` → `phone`; the month name is mapped to 1–12)
  - `type StaffTranslator = { (key: string, values?: Record<string, string | number>): string; has(key: string): boolean }` (next-intl's `t` for `admin.staff` fits); `staffMessageText(message: string, t: StaffTranslator, locale: string): string` (I-4): a Zod key (`t.has("errors." + message)`) → `t("errors." + message)`; else `matchStaffMessage`: `phone` → `t("errors.phone")`, others → `t("messages." + key, values)` with `{date}` through `formatDay(date, asLocale(locale))` and `{month}` through `formatMonth(year, month, locale)`; anything else as sent. **Tasks 6 and 7 both call it.**
  - `type RowErrorKey = "notEmployed" | "inactive" | "duplicate" | "noteNeedsStatus"`; `rowErrorKey(message: string): RowErrorKey | null`
- Produces, `lib/staff-forms.ts` (messages are keys under `admin.staff.errors`):
  - `staffSchema`: `staff_code` required ≤ 20; `full_name` required ≤ 150; `name_my` ≤ 150 default `""`; `position` required ≤ 100; `position_my` ≤ 150 default `""`; `staff_type` enum; `joined_on` ISO date (`invalidDate`); `left_on` ISO date or `""` → `null`; `phone`: `toWesternDigits`, trimmed, required, ≤ 30, `/^(?=.*[0-9])[0-9+\- ]+$/` (`phone`); `email` valid or `""` (`email`); `address` ≤ 300 default `""`; `is_active` boolean default `true`; `user` number or `null` default `null`. Refinement: `left_on` set and before `joined_on` → path `["left_on"]`, `leftBeforeJoined`. Keys `required`, `tooLong`.
  - `noteSchema = z.string().trim().max(200, "noteTooLong")`; `StaffFormInput`, `StaffFormValues`
- Produces, `app/admin/faculty/unsaved-guard.tsx` (R15): `UnsavedGuardProvider({ children })` (renders one `Modal` with `admin.staff.unsaved.*`, and while dirty a capture-phase `click` listener on `document` that, for an `a[href]` without `target="_blank"`, calls `preventDefault()` and `confirmLeave(() => router.push(href))`) and `useUnsavedGuard(): { setDirty(dirty: boolean): void; confirmLeave(proceed: () => void): void }`. `confirmLeave` runs `proceed` at once when not dirty; otherwise it opens the dialog: "Discard changes" → `setDirty(false)` then `proceed()`; "Keep editing" closes it.
- Produces, the shell `app/admin/faculty/page.tsx`: `export default function FacultyPage()` with `<Suspense fallback={<Loading />}>`, `<UnsavedGuardProvider>`, h1 `admin.staff.title`, `admin.staff.subtitle`, Tabs `staff | attendance` from `readStaffPageFilters` (tab list scrolling in its own box, like `app/admin/academics/page.tsx`); changing tab calls `confirmLeave(() => setFilters({ tab: value === "attendance" ? "attendance" : "" }))`. Stubs `export function StaffTab()` and `export function AttendanceTab()` return `null` with a comment naming Task 6 / Task 7. The shell fetches nothing; each tab shows its own loading, 403 (`forbidden.*`) and error (`loadError.*` + `common.retry`) states.
- Produces, `lib/audit-format.ts`: appended under `// Faculty management (admin slice 6).` the actions `staff.created`, `staff.updated`, `staff.deleted`, `staff.account_linked`, `staff.account_unlinked`, `staff_attendance.created`, `staff_attendance.updated`, `staff_attendance.deleted`, `staff_attendance.month_closed`, and the fields `staff_code`, `position`, `position_my`, `staff_type`, `joined_on`, `left_on`, `address`, `date`, `status`, `note`, `year`, `month`.
- Produces, nav: `faculty` `built: true`. `admin-nav.test.ts`: the test becomes `it("marks the dashboard, users, students, faculty, academics and finance as built", …)` expecting `["dashboard", "users", "students", "faculty", "academics", "finance"]`. `e2e/foundation.spec.ts`: "The 9 unbuilt sections" → "The 8 unbuilt sections", `toHaveCount(9)` → `toHaveCount(8)`, loop bound `i < 9` → `i < 8`. (The controller fixes the combined wave-1 value at merge.)
- Produces, `docs/i18n.md` (R16): at the end of the file, a heading `### Faculty management (admin slice 6)` and one bullet:
  `- Keys under \`admin.staff\`, plus the new \`audit.*\` labels, all unchecked: staff ဝန်ထမ်း; staff code ဝန်ထမ်းကုဒ်; position ရာထူး; teaching / non-teaching staff သင်ကြားရေး ဝန်ထမ်း / သင်ကြားရေးမဟုတ်သော ဝန်ထမ်း; joined date အလုပ်စဝင်သည့်ရက်; last working day နောက်ဆုံး အလုပ်ဆင်းသည့်ရက်; present / late / absent / on leave ရောက် / နောက်ကျ / ပျက် / ခွင့်; close month လကို ပိတ်မည်; school days marked မှတ်ထားသော ကျောင်းဖွင့်ရက်; gaps ကွက်လပ်; \`month.closeGaps\` uses \`{count}\` once (Burmese has no plural form); and the Burmese names and positions in \`_demo_staff.py\`.`
- Produces, strings (en + my), **all of them now**. Keys under `admin.staff.` unless they start with `audit.`:

  | Key | English | Burmese |
  |---|---|---|
  | `title` | Faculty and staff | ဆရာ/ဆရာမနှင့် ဝန်ထမ်းများ |
  | `subtitle` | Keep a record for every staff member and mark their attendance each day. | ဝန်ထမ်းတစ်ဦးချင်းစီ၏ မှတ်တမ်းကို ထားရှိပြီး နေ့စဉ် တက်ရောက်မှုကို မှတ်သားပါ။ |
  | `tabs.label` | Faculty and staff | ဆရာ/ဆရာမနှင့် ဝန်ထမ်းများ |
  | `tabs.staff` | Staff | ဝန်ထမ်းများ |
  | `tabs.attendance` | Attendance | တက်ရောက်မှု |
  | `forbidden.title` | You don't have access to staff records | ဝန်ထမ်းမှတ်တမ်းများကို ကြည့်ရှုခွင့် မရှိပါ |
  | `forbidden.description` | Only school admins can see this page. | ကျောင်းစီမံခန့်ခွဲသူများသာ ဤစာမျက်နှာကို ကြည့်ရှုနိုင်ပါသည်။ |
  | `loadError.title` | We couldn't load this | ဤအချက်အလက်များကို ဖွင့်၍ မရပါ |
  | `loadError.description` | Check your connection and try again. | အင်တာနက် ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။ |
  | `genericError` | Something went wrong. Try again. | တစ်ခုခု မှားယွင်းသွားပါသည်။ ထပ်မံကြိုးစားပါ။ |
  | `unsaved.title` | Discard unsaved changes? | မသိမ်းရသေးသော ပြောင်းလဲမှုများကို ပယ်ဖျက်မလား။ |
  | `unsaved.description` | The attendance you changed for this day hasn't been saved. | ဤနေ့အတွက် ပြောင်းလဲထားသော တက်ရောက်မှုကို မသိမ်းရသေးပါ။ |
  | `unsaved.discard` | Discard changes | ပြောင်းလဲမှုများကို ပယ်ဖျက်မည် |
  | `unsaved.stay` | Keep editing | ဆက်ပြင်မည် |
  | `staffType.teaching` | Teaching staff | သင်ကြားရေး ဝန်ထမ်း |
  | `staffType.non_teaching` | Non-teaching staff | သင်ကြားရေးမဟုတ်သော ဝန်ထမ်း |
  | `status.active` | Active | လက်ရှိ |
  | `status.left` | Left | ထွက်သွားပြီ |
  | `status.inactive` | Inactive | ပိတ်ထား |
  | `badges.loginInactive` | Login inactive | အကောင့် ပိတ်ထား |
  | `badges.loginRoleChanged` | Login role changed | အကောင့်၏ အခန်းကဏ္ဍ ပြောင်းသွားပြီ |
  | `mark.present` | Present | ရောက် |
  | `mark.late` | Late | နောက်ကျ |
  | `mark.absent` | Absent | ပျက် |
  | `mark.leave` | On leave | ခွင့် |
  | `list.searchLabel` | Search staff | ဝန်ထမ်း ရှာရန် |
  | `list.searchPlaceholder` | Name, staff code, phone or position | အမည်၊ ဝန်ထမ်းကုဒ်၊ ဖုန်း သို့မဟုတ် ရာထူး |
  | `list.typeFilter` | Type | အမျိုးအစား |
  | `list.allTypes` | All types | အမျိုးအစား အားလုံး |
  | `list.statusFilter` | Status | အခြေအနေ |
  | `list.allStatuses` | All statuses | အခြေအနေ အားလုံး |
  | `list.loginFilter` | Login | အကောင့် |
  | `list.allLogins` | All | အားလုံး |
  | `list.linked` | Linked | ချိတ်ထားသည် |
  | `list.noLogin` | No login | အကောင့် မရှိ |
  | `list.add` | Add staff member | ဝန်ထမ်း ထည့်မည် |
  | `list.caption` | Staff members, by name | ဝန်ထမ်းများ (အမည်အလိုက်) |
  | `list.columns.code` | Staff code | ဝန်ထမ်းကုဒ် |
  | `list.columns.name` | Name | အမည် |
  | `list.columns.position` | Position | ရာထူး |
  | `list.columns.type` | Type | အမျိုးအစား |
  | `list.columns.phone` | Phone | ဖုန်း |
  | `list.columns.login` | Login | အကောင့် |
  | `list.columns.status` | Status | အခြေအနေ |
  | `list.loginRole` | {email} · {role} | {email} · {role} |
  | `list.empty.title` | Add your first staff member | ပထမဆုံး ဝန်ထမ်းကို ထည့်ပါ |
  | `list.empty.description` | Teachers, office staff, drivers and cleaners each get a record here. | ဆရာ/ဆရာမ၊ ရုံးဝန်ထမ်း၊ ယာဉ်မောင်းနှင့် သန့်ရှင်းရေးဝန်ထမ်း တစ်ဦးစီအတွက် ဤနေရာတွင် မှတ်တမ်း ထားရှိပါ။ |
  | `list.emptyFiltered` | No staff member matches these filters. | ဤစစ်ထုတ်ချက်များနှင့် ကိုက်ညီသော ဝန်ထမ်း မရှိပါ။ |
  | `list.clearFilters` | Show all staff | ဝန်ထမ်း အားလုံးကို ပြမည် |
  | `list.added` | Added {name}. | {name} ကို ထည့်ပြီးပါပြီ။ |
  | `list.saved` | Saved {name}. | {name} ကို သိမ်းပြီးပါပြီ။ |
  | `list.deleted` | Deleted {name}. | {name} ကို ဖျက်ပြီးပါပြီ။ |
  | `form.addTitle` | Add staff member | ဝန်ထမ်း ထည့်မည် |
  | `form.editTitle` | Edit {name} | {name} ကို ပြင်ဆင်မည် |
  | `form.staffCode` | Staff code | ဝန်ထမ်းကုဒ် |
  | `form.fullName` | Full name | အမည်အပြည့်အစုံ |
  | `form.nameMy` | Name in Burmese | မြန်မာအမည် |
  | `form.position` | Position | ရာထူး |
  | `form.positionMy` | Position in Burmese | ရာထူး (မြန်မာ) |
  | `form.staffType` | Staff type | ဝန်ထမ်း အမျိုးအစား |
  | `form.joinedOn` | Joined date | အလုပ်စဝင်သည့်ရက် |
  | `form.leftOn` | Last working day | နောက်ဆုံး အလုပ်ဆင်းသည့်ရက် |
  | `form.leftOnHint` | Leave it empty while they still work here. | ယခုထိ အလုပ်ဆင်းနေဆဲဖြစ်ပါက ဗလာထားပါ။ |
  | `form.phone` | Phone | ဖုန်းနံပါတ် |
  | `form.phoneHint` | Digits, spaces, + and - only. | ဂဏန်း၊ space၊ + နှင့် - သာ ရေးပါ။ |
  | `form.email` | Email | အီးမေးလ် |
  | `form.address` | Address | လိပ်စာ |
  | `form.active` | Active | အသုံးပြုနေဆဲ |
  | `form.activeHint` | Inactive staff aren't on the attendance sheet. | ပိတ်ထားသော ဝန်ထမ်းများကို တက်ရောက်မှုစာရင်းတွင် မပြပါ။ |
  | `form.fillFromLogin` | Fill from a login | အကောင့်မှ ဖြည့်မည် |
  | `form.fillHint` | Fills in the name, phone and email, and links the login when you save. | အမည်၊ ဖုန်းနှင့် အီးမေးလ်ကို ဖြည့်ပေးပြီး သိမ်းသည့်အခါ အကောင့်ကို ချိတ်ပေးပါမည်။ |
  | `form.noLoginChoice` | No login | အကောင့် မချိတ်ပါ |
  | `form.loginOption` | {name} · {email} · {role} | {name} · {email} · {role} |
  | `form.login` | Login | အကောင့် |
  | `form.noLinkedLogin` | No login is linked. | ချိတ်ထားသော အကောင့် မရှိပါ။ |
  | `form.linkLogin` | Link a login | အကောင့် ချိတ်မည် |
  | `form.unlink` | Unlink | ချိတ်ဆက်မှု ဖြုတ်မည် |
  | `form.chooseLogin` | Choose a login | အကောင့် ရွေးပါ |
  | `form.noOptions` | There's no faculty, finance or school admin login left to link. | ချိတ်ရန် ကျန်သော ဆရာ/ဆရာမ၊ ငွေစာရင်း သို့မဟုတ် ကျောင်းစီမံခန့်ခွဲသူ အကောင့် မရှိပါ။ |
  | `form.link` | Link | ချိတ်မည် |
  | `form.linked` | Linked {email}. | {email} ကို ချိတ်ပြီးပါပြီ။ |
  | `form.unlinked` | Unlinked the login. | အကောင့် ချိတ်ဆက်မှုကို ဖြုတ်ပြီးပါပြီ။ |
  | `form.save` | Save | သိမ်းမည် |
  | `form.saving` | Saving… | သိမ်းနေသည်… |
  | `form.delete` | Delete | ဖျက်မည် |
  | `form.deleteTitle` | Delete {name}? | {name} ကို ဖျက်မလား။ |
  | `form.deleteDescription` | Only a staff member with no attendance marks can be deleted. Otherwise, make them inactive. | တက်ရောက်မှု မှတ်တမ်း မရှိသော ဝန်ထမ်းကိုသာ ဖျက်နိုင်ပါသည်။ မဟုတ်ပါက ပိတ်ထားပါ။ |
  | `form.confirmDelete` | Delete staff member | ဝန်ထမ်းကို ဖျက်မည် |
  | `form.back` | Back | နောက်သို့ |
  | `form.deleteBlocked` | This staff member has {count, plural, one {# attendance mark} other {# attendance marks}}, so the record can't be deleted. Make them inactive instead. | ဤဝန်ထမ်းတွင် တက်ရောက်မှု မှတ်တမ်း {count} ခု ရှိသောကြောင့် ဖျက်၍ မရပါ။ ယင်းအစား ပိတ်ထားပါ။ |
  | `errors.required` | Fill this in. | ဤအကွက်ကို ဖြည့်ပါ။ |
  | `errors.tooLong` | This is too long. | စာလုံးရေ များလွန်းပါသည်။ |
  | `errors.invalidDate` | Enter a valid date. | မှန်ကန်သော ရက်စွဲကို ထည့်ပါ။ |
  | `errors.phone` | Use digits, spaces, + and - only. | ဂဏန်း၊ space၊ + နှင့် - သာ ရေးပါ။ |
  | `errors.email` | Enter a valid email address. | မှန်ကန်သော အီးမေးလ်လိပ်စာကို ထည့်ပါ။ |
  | `errors.leftBeforeJoined` | The last working day can't be before the joined date. | နောက်ဆုံး အလုပ်ဆင်းသည့်ရက်သည် အလုပ်စဝင်သည့်ရက်ထက် စော၍ မရပါ။ |
  | `errors.noteTooLong` | Use 200 characters or fewer. | စာလုံး ၂၀၀ ထက် မပိုစေရပါ။ |
  | `messages.staffCodeTaken` | Staff code {code} is already used. | ဝန်ထမ်းကုဒ် {code} ကို အသုံးပြုပြီးဖြစ်ပါသည်။ |
  | `messages.leftBeforeJoined` | The last working day can't be before the joined date. | နောက်ဆုံး အလုပ်ဆင်းသည့်ရက်သည် အလုပ်စဝင်သည့်ရက်ထက် စော၍ မရပါ။ |
  | `messages.joinedAfterFirstMark` | The joined date can't be after this person's first attendance mark ({date}). | အလုပ်စဝင်သည့်ရက်သည် ဤဝန်ထမ်း၏ ပထမဆုံး တက်ရောက်မှုမှတ်တမ်း ({date}) ထက် နောက်ကျ၍ မရပါ။ |
  | `messages.leftBeforeLastMark` | The last working day can't be before this person's last attendance mark ({date}). | နောက်ဆုံး အလုပ်ဆင်းသည့်ရက်သည် ဤဝန်ထမ်း၏ နောက်ဆုံး တက်ရောက်မှုမှတ်တမ်း ({date}) ထက် စော၍ မရပါ။ |
  | `messages.monthClosed` | {month} is closed. Its attendance can't change. | {month} ကို ပိတ်ပြီးဖြစ်သောကြောင့် တက်ရောက်မှုကို ပြောင်း၍ မရပါ။ |
  | `messages.accountTaken` | This login is already linked to another staff member. | ဤအကောင့်ကို အခြားဝန်ထမ်းတစ်ဦးနှင့် ချိတ်ထားပြီးဖြစ်ပါသည်။ |
  | `messages.unlinkFirst` | Unlink the current login first. | လက်ရှိ အကောင့်ကို အရင် ဖြုတ်ပါ။ |
  | `messages.noAccount` | This staff member has no linked login. | ဤဝန်ထမ်းတွင် ချိတ်ထားသော အကောင့် မရှိပါ။ |
  | `messages.futureDay` | You can't mark a day in the future. | နောင်ရက်အတွက် မှတ်၍ မရပါ။ |
  | `messages.rowsRefused` | Nothing was saved. Fix the marked rows and try again. | ဘာမှ မသိမ်းရသေးပါ။ အမှတ်အသားပြထားသော အတန်းများကို ပြင်ပြီး ထပ်မံကြိုးစားပါ။ |
  | `messages.alreadyClosed` | This month is already closed. | ဤလကို ပိတ်ပြီးဖြစ်ပါသည်။ |
  | `messages.closeTooEarly` | You can close a month on its last day or later. | လ၏ နောက်ဆုံးရက် သို့မဟုတ် ယင်းနောက်ပိုင်းမှသာ ပိတ်နိုင်ပါသည်။ |
  | `messages.nothingMarked` | Nothing is marked in this month yet. | ဤလတွင် မှတ်ထားသည်များ မရှိသေးပါ။ |
  | `attendance.viewLabel` | View | ကြည့်ရန် |
  | `attendance.day` | Day | နေ့ |
  | `attendance.month` | Month | လ |
  | `day.date` | Date | ရက်စွဲ |
  | `day.caption` | Attendance on {date} | {date} နေ့ တက်ရောက်မှု |
  | `day.notMarked` | Not marked | မမှတ်ရသေး |
  | `day.count` | {label}: {count} | {label}: {count} |
  | `day.markRest` | Mark the rest present | ကျန်သူများကို ရောက်ဟု မှတ်မည် |
  | `day.save` | Save changes | ပြောင်းလဲမှုများ သိမ်းမည် |
  | `day.saving` | Saving… | သိမ်းနေသည်… |
  | `day.saved` | Saved the attendance for {date}. | {date} နေ့ တက်ရောက်မှုကို သိမ်းပြီးပါပြီ။ |
  | `day.unsaved` | {count, plural, one {# change not saved} other {# changes not saved}} | မသိမ်းရသေးသော ပြောင်းလဲမှု {count} ခု |
  | `day.statusGroup` | Attendance for {name} | {name} ၏ တက်ရောက်မှု |
  | `day.addNote` | Add note | မှတ်ချက် ထည့်မည် |
  | `day.editNote` | Edit note | မှတ်ချက် ပြင်မည် |
  | `day.note` | Note for {name} | {name} အတွက် မှတ်ချက် |
  | `day.markedBy` | Marked by {name} | {name} မှတ်ခဲ့သည် |
  | `day.closedBanner` | This month is closed. Its attendance can't change. | ဤလကို ပိတ်ပြီးဖြစ်သောကြောင့် တက်ရောက်မှုကို ပြောင်း၍ မရပါ။ |
  | `day.empty.title` | No staff on this day | ဤနေ့တွင် ဝန်ထမ်း မရှိပါ |
  | `day.empty.description` | Add your first staff member on the Staff tab. | ဝန်ထမ်းများ တက်ဘ်တွင် ပထမဆုံး ဝန်ထမ်းကို ထည့်ပါ။ |
  | `day.goToStaff` | Go to Staff | ဝန်ထမ်းများသို့ သွားမည် |
  | `rowErrors.notEmployed` | Wasn't on staff on this day. | ဤနေ့တွင် ဝန်ထမ်းအဖြစ် မရှိပါ။ |
  | `rowErrors.inactive` | Inactive. Reactivate them to mark a new day. | ပိတ်ထားပါသည်။ ရက်သစ် မှတ်ရန် ပြန်ဖွင့်ပါ။ |
  | `rowErrors.duplicate` | Listed twice in this save. | ဤသိမ်းမှုတွင် နှစ်ကြိမ် ပါနေပါသည်။ |
  | `rowErrors.noteNeedsStatus` | Choose a status before adding a note. | မှတ်ချက် မထည့်မီ အခြေအနေကို ရွေးပါ။ |
  | `month.previous` | Previous month | ယခင်လ |
  | `month.next` | Next month | နောက်လ |
  | `month.open` | Open | ဖွင့်ထား |
  | `month.closed` | Closed | ပိတ်ပြီး |
  | `month.closedBy` | Closed by {name} on {date} | {date} တွင် {name} ပိတ်ခဲ့သည် |
  | `month.schoolDaysMarked` | School days marked: {count} | မှတ်ထားသော ကျောင်းဖွင့်ရက်: {count} |
  | `month.schoolDaysHint` | Days on which anyone was marked. Gaps are those days when a person was on staff but not marked. | တစ်ဦးဦးကို မှတ်ထားသော ရက်များ ဖြစ်ပါသည်။ ကွက်လပ်ဆိုသည်မှာ ဝန်ထမ်းဖြစ်နေသော်လည်း မမှတ်ရသေးသည့် ရက်များ ဖြစ်ပါသည်။ |
  | `month.caption` | Attendance in {month} | {month} တက်ရောက်မှု |
  | `month.columns.name` | Name | အမည် |
  | `month.columns.gaps` | Gaps | ကွက်လပ် |
  | `month.close` | Close month | လကို ပိတ်မည် |
  | `month.closeTitle` | Close {month}? | {month} ကို ပိတ်မလား။ |
  | `month.closeNoGaps` | Everyone is marked on every school day. | ကျောင်းဖွင့်ရက်တိုင်းတွင် လူတိုင်းကို မှတ်ပြီးပါပြီ။ |
  | `month.closeGaps` | {count, plural, one {# person has gaps.} other {# people have gaps.}} | ကွက်လပ်ရှိသူ {count} ဦး ရှိပါသည်။ |
  | `month.closePayroll` | Payroll will read these figures. | လစာတွက်ချက်ရာတွင် ဤကိန်းဂဏန်းများကို အသုံးပြုပါမည်။ |
  | `month.closeFinal` | After you close it, this month's attendance can't change. | ပိတ်ပြီးနောက် ဤလ၏ တက်ရောက်မှုကို ပြောင်း၍ မရတော့ပါ။ |
  | `month.confirmClose` | Close month | လကို ပိတ်မည် |
  | `month.closing` | Closing… | ပိတ်နေသည်… |
  | `month.closedDone` | {month} is closed. | {month} ကို ပိတ်ပြီးပါပြီ။ |
  | `month.empty.title` | Mark today's attendance | ယနေ့ တက်ရောက်မှုကို မှတ်ပါ |
  | `month.empty.description` | This month's figures appear here once a day is marked. | တစ်ရက်ရက် မှတ်ပြီးသည်နှင့် ဤလ၏ ကိန်းဂဏန်းများကို ဤနေရာတွင် မြင်ရပါမည်။ |
  | `month.openDay` | Open today's sheet | ယနေ့ စာရင်းကို ဖွင့်မည် |
  | `audit.actions.staff.created` | Staff record created | ဝန်ထမ်းမှတ်တမ်း ထည့်သွင်းခြင်း |
  | `audit.actions.staff.updated` | Staff record updated | ဝန်ထမ်းမှတ်တမ်း ပြင်ဆင်ခြင်း |
  | `audit.actions.staff.deleted` | Staff record deleted | ဝန်ထမ်းမှတ်တမ်း ဖျက်ခြင်း |
  | `audit.actions.staff.account_linked` | Staff login linked | ဝန်ထမ်း အကောင့် ချိတ်ဆက်ခြင်း |
  | `audit.actions.staff.account_unlinked` | Staff login unlinked | ဝန်ထမ်း အကောင့် ချိတ်ဆက်မှု ဖြုတ်ခြင်း |
  | `audit.actions.staff_attendance.created` | Staff attendance marked | ဝန်ထမ်း တက်ရောက်မှု မှတ်ခြင်း |
  | `audit.actions.staff_attendance.updated` | Staff attendance changed | ဝန်ထမ်း တက်ရောက်မှု ပြင်ဆင်ခြင်း |
  | `audit.actions.staff_attendance.deleted` | Staff attendance cleared | ဝန်ထမ်း တက်ရောက်မှု ဖျက်ခြင်း |
  | `audit.actions.staff_attendance.month_closed` | Staff attendance month closed | ဝန်ထမ်း တက်ရောက်မှု လ ပိတ်ခြင်း |
  | `audit.fields.staff_code` | Staff code | ဝန်ထမ်းကုဒ် |
  | `audit.fields.position` | Position | ရာထူး |
  | `audit.fields.position_my` | Position in Burmese | ရာထူး (မြန်မာ) |
  | `audit.fields.staff_type` | Staff type | ဝန်ထမ်း အမျိုးအစား |
  | `audit.fields.joined_on` | Joined date | အလုပ်စဝင်သည့်ရက် |
  | `audit.fields.left_on` | Last working day | နောက်ဆုံး အလုပ်ဆင်းသည့်ရက် |
  | `audit.fields.address` | Address | လိပ်စာ |
  | `audit.fields.date` | Date | ရက်စွဲ |
  | `audit.fields.status` | Status | အခြေအနေ |
  | `audit.fields.note` | Note | မှတ်ချက် |
  | `audit.fields.year` | Year | ခုနှစ် |
  | `audit.fields.month` | Month | လ |

  The month table's present / late / absent / on leave headers reuse `mark.*`; the login role reuses `roles.*`; "(optional)" reuses `common.optional`; Retry reuses `common.retry`.

- [ ] **Step 1: Write the failing helper and schema tests.**

```ts
// lib/staff-helpers.test.ts
const brief = (id: number, over: Partial<StaffBrief> = {}): StaffBrief => ({ id, staff_code: `T-00${id}`, full_name: `Person ${id}`,
  name_my: "", position: "Teacher", position_my: "", staff_type: "teaching", is_active: true, ...over });
const row = (id: number, status: MarkStatus | null = null, note = ""): DayRow => ({ staff: brief(id), status, note, marked_by: null, updated_at: null });

expect(toWesternDigits("၀၉ ၄၅၀-၁၂၃")).toBe("09 450-123");
expect(displayName({ full_name: "U Aung Naing", name_my: "ဦးအောင်နိုင်" }, "my")).toBe("ဦးအောင်နိုင်");
expect(displayName({ full_name: "U Aung Naing", name_my: " " }, "my")).toBe("U Aung Naing");
expect(displayPosition({ position: "Driver", position_my: "ယာဉ်မောင်း" }, "en")).toBe("Driver");

const login = (role: Role, is_active = true) => ({ id: 1, email: "a@b.co", full_name: "A", role, is_active });
expect(staffBadges({ status: "active", user: null })).toEqual([]);
expect(staffBadges({ status: "left", user: login("faculty", false) })).toEqual(["left", "loginInactive"]);
expect(staffBadges({ status: "inactive", user: login("parent") })).toEqual(["inactive", "loginRoleChanged"]);

expect(toggleStatus("present", "present")).toBeNull();
expect(toggleStatus(null, "late")).toBe("late");
expect(toggleStatus("late", "absent")).toBe("absent");

const rows = [row(1, "absent", "Sick"), row(2), row(3)];
expect(markRestPresent(rows, { 3: { status: null, note: "x" } })).toEqual({ 2: { status: "present", note: "" }, 3: { status: "present", note: "x" } });
expect(stagedEntries(rows, { 1: { status: "absent", note: " Sick " }, 2: { status: "late", note: "" }, 3: { status: null, note: "" } }))
  .toEqual([{ staff: 2, status: "late", note: "" }]);                                       // unchanged rows are left out
expect(stagedEntries(rows, { 1: { status: null, note: "" } })).toEqual([{ staff: 1, status: null, note: "" }]);
expect(dayCounts(rows, { 2: { status: "present", note: "" } })).toEqual({ present: 1, late: 0, absent: 1, leave: 0, notMarked: 1 });

expect(monthOf("2026-12-28")).toEqual({ year: 2026, month: 12 });
expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
expect(monthBounds(2026, 2)).toEqual({ first: "2026-02-01", last: "2026-02-28" });
expect(monthBounds(2028, 2).last).toBe("2028-02-29");
expect(isAfterMonth({ year: 2027, month: 1 }, { year: 2026, month: 12 })).toBe(true);
expect(formatMonth(2026, 11, "en")).toBe("November 2026");
expect(peopleWithGaps([{ gaps: 0 }, { gaps: 2 }, { gaps: 1 }] as MonthRow[])).toBe(2);

const read = (q: string) => readStaffPageFilters(new URLSearchParams(q));
expect(read("")).toEqual({ tab: "", view: "", date: "", year: "", month: "", search: "", type: "", status: "", login: "", page: 1 });
expect(read("tab=attendance&view=month&year=2026&month=11")).toMatchObject({ tab: "attendance", view: "month", year: "2026", month: "11" });
expect(read("tab=nope&view=week&date=28-12-2026&month=13&status=active&type=x&login=y&page=3"))
  .toEqual({ tab: "", view: "", date: "", year: "", month: "", search: "", type: "", status: "", login: "", page: 3 });
expect(read("status=all&type=non_teaching&login=none&search=Aung").status).toBe("all");

expect(matchStaffMessage("Staff code T-001 is already used.")).toEqual({ key: "staffCodeTaken", values: { code: "T-001" } });
expect(matchStaffMessage("The joined date can't be after this person's first attendance mark (2026-11-03)."))
  .toEqual({ key: "joinedAfterFirstMark", values: { date: "2026-11-03" } });
expect(matchStaffMessage("The leaving date can't be before this person's last attendance mark (2026-12-21).")?.key).toBe("leftBeforeLastMark");
expect(matchStaffMessage("November 2026 is closed. Its attendance can't change.")).toEqual({ key: "monthClosed", values: { year: 2026, month: 11 } });
expect(matchStaffMessage("Nothing was saved. Fix the marked rows and try again.")?.key).toBe("rowsRefused");
expect(matchStaffMessage("Use digits, spaces, + and - only.")?.key).toBe("phone");
expect(matchStaffMessage("This field is required.")).toBeNull();
expect(rowErrorKey("U Aung Naing is inactive. Reactivate them to mark a new day.")).toBe("inactive");
expect(rowErrorKey("Daw Mya Sein wasn't on staff on this day.")).toBe("notEmployed");
expect(rowErrorKey("Choose a status for Ko Ko before adding a note.")).toBe("noteNeedsStatus");
expect(rowErrorKey("Ko Ko is in this save more than once.")).toBe("duplicate");

// staffMessageText with next-intl's createTranslator (as lib/finance/i18n.test.ts does)
const tEn = createTranslator({ locale: "en", messages: en, namespace: "admin.staff" });
const tMy = createTranslator({ locale: "my", messages: my, namespace: "admin.staff" });
expect(staffMessageText("The joined date can't be after this person's first attendance mark (2026-11-03).", tEn, "en"))
  .toBe("The joined date can't be after this person's first attendance mark (Nov 3, 2026).");
expect(staffMessageText("November 2026 is closed. Its attendance can't change.", tEn, "en")).toBe("November 2026 is closed. Its attendance can't change.");
expect(staffMessageText("November 2026 is closed. Its attendance can't change.", tMy, "my"))
  .toBe(`${formatMonth(2026, 11, "my")} ကို ပိတ်ပြီးဖြစ်သောကြောင့် တက်ရောက်မှုကို ပြောင်း၍ မရပါ။`);
expect(staffMessageText("Use digits, spaces, + and - only.", tMy, "my")).toBe("ဂဏန်း၊ space၊ + နှင့် - သာ ရေးပါ။");
expect(staffMessageText("leftBeforeJoined", tEn, "en")).toBe("The last working day can't be before the joined date.");   // a Zod key
expect(staffMessageText("This field is required.", tMy, "my")).toBe("This field is required.");                    // as sent
```

```ts
// lib/staff-forms.test.ts
const valid = { staff_code: "S-001", full_name: "U Aung Naing", position: "Driver", staff_type: "non_teaching",
  joined_on: "2024-06-03", left_on: "", phone: "09 400 000 011" };
expect(staffSchema.parse(valid)).toEqual({ ...valid, name_my: "", position_my: "", left_on: null, email: "", address: "", is_active: true, user: null });
expect(staffSchema.parse({ ...valid, phone: " ၀၉-၄၅၀ ၁၂၃ " }).phone).toBe("09-450 123");
expect(staffSchema.safeParse({ ...valid, phone: "09 abc" }).error?.issues[0].message).toBe("phone");
expect(staffSchema.safeParse({ ...valid, phone: "+-" }).error?.issues[0].message).toBe("phone");
expect(staffSchema.safeParse({ ...valid, phone: "  " }).error?.issues[0].message).toBe("required");
expect(staffSchema.safeParse({ ...valid, staff_code: "x".repeat(21) }).error?.issues[0].message).toBe("tooLong");
expect(staffSchema.safeParse({ ...valid, email: "nope" }).error?.issues[0].message).toBe("email");
expect(staffSchema.safeParse({ ...valid, joined_on: "2024-13-01" }).error?.issues[0].message).toBe("invalidDate");
expect(staffSchema.safeParse({ ...valid, left_on: "2024-06-02" }).error?.issues[0]).toMatchObject({ path: ["left_on"], message: "leftBeforeJoined" });
expect(staffSchema.parse({ ...valid, left_on: "2024-06-03" }).left_on).toBe("2024-06-03");          // same day is fine
expect(noteSchema.safeParse("x".repeat(201)).error?.issues[0].message).toBe("noteTooLong");
expect(noteSchema.parse("  Flat tyre ")).toBe("Flat tyre");
```

- [ ] **Step 2: Run them to verify they fail.** `npx vitest run lib/staff-helpers.test.ts lib/staff-forms.test.ts`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** `types/staff.ts`, `lib/staff-helpers.ts` (without `staffMessageText`'s strings yet, the last block of asserts still fails), `lib/staff-forms.ts`.
- [ ] **Step 4: Implement the service hooks**, then **add every string** in the table to both message files, the `audit-format.ts` entries (and the appended actions in `audit-format.test.ts`'s expected list), and the `docs/i18n.md` heading and bullet. Run `npx vitest run lib/staff-helpers.test.ts lib/staff-forms.test.ts lib/messages-parity.test.ts lib/audit-format.test.ts`. Expected: PASS.
- [ ] **Step 5: Write the failing shell and guard tests.**
  - `unsaved-guard.test.tsx` (`next/navigation` mocked in this file with its own `push` spy; a test component inside the provider with buttons "dirty", "clean", "go" (calls `confirmLeave(onGo)`) and a link `<a href="/admin/students">Students</a>`):
    - `runs the action at once when nothing is staged`: "go" → `onGo` called once, no dialog.
    - `asks first when changes are staged and discards on confirm`: "dirty", "go" → a dialog "Discard unsaved changes?"; `onGo` not called; "Discard changes" → `onGo` called once, and a second "go" runs at once.
    - `keeps the changes on Keep editing`: "dirty", "go", "Keep editing" → dialog closed, `onGo` not called.
    - `catches an in-app link while dirty`: "dirty", click "Students" → the click event's `defaultPrevented` is true and the dialog shows; "Discard changes" → `push` called with `"/admin/students"`. Not dirty → no dialog, `defaultPrevented` false.
  - `page.test.tsx` (fetch answers by path: `/api/admin/staff/` → `{ count: 0, next: null, previous: null, results: [] }`, `/api/admin/staff-attendance/day/` → `{ date: "2026-12-28", month_closed: false, rows: [] }`, anything else 404; assert only shell things):
    - `shows the title and two tabs with Staff selected`: h1 "Faculty and staff"; tabs "Staff" (`aria-selected="true"`) and "Attendance".
    - `opens the tab named in the URL`: `setTestUrl("/admin/faculty", "?tab=attendance")` → "Attendance" selected.
    - `switching tabs writes the URL`: Radix switches on `mousedown` (dispatch `new MouseEvent("mousedown", { bubbles: true, button: 0 })` inside `act`) → `window.location.search` is `?tab=attendance`; back to Staff → `""`.
    - `asks before leaving the Attendance tab with unsaved changes`: `vi.mock("./AttendanceTab", …)` with a component that calls `useUnsavedGuard().setDirty(true)` on mount; mousedown "Staff" → the dialog shows and the tab stays "Attendance"; "Discard changes" → "Staff" selected.
- [ ] **Step 6: Implement** `unsaved-guard.tsx`, the shell and the two stubs, then the nav change, the `admin-nav.test.ts` change and the foundation e2e change. Run `npx vitest run app/admin/faculty lib/admin-nav.test.ts`. Expected: PASS.
- [ ] **Step 7: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass; the build lists `/admin/faculty`.
- [ ] **Step 8: Commit.**

```bash
git add frontend/types/staff.ts frontend/services/staff.ts frontend/lib/staff-forms.ts frontend/lib/staff-forms.test.ts \
  frontend/lib/staff-helpers.ts frontend/lib/staff-helpers.test.ts frontend/app/admin/faculty/page.tsx \
  frontend/app/admin/faculty/page.test.tsx frontend/app/admin/faculty/unsaved-guard.tsx frontend/app/admin/faculty/unsaved-guard.test.tsx \
  frontend/app/admin/faculty/StaffTab.tsx frontend/app/admin/faculty/AttendanceTab.tsx frontend/messages/en.json frontend/messages/my.json \
  frontend/lib/audit-format.ts frontend/lib/audit-format.test.ts frontend/lib/admin-nav.ts frontend/lib/admin-nav.test.ts \
  frontend/e2e/foundation.spec.ts docs/i18n.md
git commit -m "admin: faculty management foundation (types, service hooks, schemas, helpers, strings, page shell)" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Staff tab: list, filters, add / edit form, login link, delete

**Files:**
- Modify: `frontend/app/admin/faculty/StaffTab.tsx` (replace the stub)
- Create: `frontend/app/admin/faculty/StaffFormModal.tsx`
- Test: `frontend/app/admin/faculty/StaffTab.test.tsx`, `frontend/app/admin/faculty/StaffFormModal.test.tsx`

**Interfaces:**
- Consumes: Task 5's `useStaffList`, `useStaffAccountOptions`, `useSaveStaff`, `useDeleteStaff`, `useLinkStaffAccount`, `useUnlinkStaffAccount`, `readStaffPageFilters`, `displayName`, `displayPosition`, `staffBadges`, `staffMessageText`, `staffSchema`; `usedByEntries`, `apiErrorToFieldErrors`, `yangonToday`; `DataTable`, `SearchBar`, `Pagination`, `Modal`, `FormInput`, `ToneBadge`, `EmptyState`, `Loading`.
- Produces:
  - `StaffTab()`: no props.
  - `StaffFormModal({ staff, open, onOpenChange, onDone, returnFocusTo }: { staff: StaffMember | null; open: boolean; onOpenChange: (open: boolean) => void; onDone: (result: { kind: "added" | "saved" | "deleted"; name: string }) => void; returnFocusTo: RefObject<HTMLElement | null> })`. `staff === null` is the add form.

- [ ] **Step 1: Write the failing tests.** Harness: real `QueryClient`, `NextIntlClientProvider`, fetch answering by path and method, `createNavigationMock("/admin/faculty")`, today fixed at 2026-12-28. Rows: `driver` (S-001 "U Aung Naing" / "ဦးအောင်နိုင်", Driver / ယာဉ်မောင်း, non_teaching, phone "09 400 000 011", no login, status active) and `teacher` (T-001 "Daw Hnin Wai", Myanmar teacher, teaching, login `{ id: 7, email: "teacher1@demo.zeeqwat.test", full_name: "Daw Hnin Wai", role: "faculty", is_active: true }`).
  - `StaffTab.test.tsx`:
    - `lists staff with code, name, position, type, phone, login and status`: row 1 contains "S-001", "U Aung Naing", "Driver", "Non-teaching staff", "09 400 000 011", "No login", "Active"; row 2 contains "teacher1@demo.zeeqwat.test · Faculty".
    - `shows the warning badges`: `status: "left"` and a login `{ role: "parent", is_active: false }` → "Left", "Login inactive" and "Login role changed".
    - `shows Burmese names and positions in Burmese`: locale `my` → "ဦးအောင်နိုင်" and "ယာဉ်မောင်း".
    - `asks for active staff by default and writes filters to the URL`: the first request is `/api/admin/staff/?status=active`; "All statuses" → no `status` in the next request and `window.location.search` contains `status=all`; "Non-teaching staff" and "No login" → the request contains `staff_type=non_teaching&login=none`; typing "Aung" (the `SearchBar` debounces 300 ms; `waitFor` the request) → `search=Aung` and `page` back to 1.
    - `guides the first step when there's no staff`: `count: 0` with default filters → "Add your first staff member"; with `?status=left` → "No staff member matches these filters." and "Show all staff", which clears the filters.
    - `pages through the list`: `count: 21` → "Next" requests `page=2`.
    - `announces a saved record and returns focus`: "Add staff member", submit a valid form → `role="status"` "Added U Aung Naing." and focus on "Add staff member".
  - `StaffFormModal.test.tsx`:
    - `adds a staff member with today as the joined date`: "Joined date" is `2026-12-28`; fill code, name, position, type "Non-teaching staff", phone `၀၉ ၄၀၀ ၀၀၀ ၀၁၁` → `POST /api/admin/staff/` with body exactly `{ staff_code: "S-001", full_name: "U Aung Naing", name_my: "", position: "Driver", position_my: "", staff_type: "non_teaching", joined_on: "2026-12-28", left_on: null, phone: "09 400 000 011", email: "", address: "", is_active: true, user: null }`; `onDone` gets `{ kind: "added", name: "U Aung Naing" }`.
    - `shows field errors before sending`: empty submit → "Fill this in." under Staff code; last working day before the joined date → "The last working day can't be before the joined date."; no POST.
    - `fills from a login and links it on save`: options `[{ id: 9, full_name: "E2E Teacher", email: "t@e2e.test", phone: "09 555", role: "faculty" }]`; choose "E2E Teacher · t@e2e.test · Faculty" → Full name, Phone, Email filled; the POST body has `user: 9`. "No login" again → `user: null`, typed values kept.
    - `shows the server's refusal in Burmese on its field`: locale `my`; 400 `{ staff_code: ["Staff code S-001 is already used."] }` → "ဝန်ထမ်းကုဒ် S-001 ကို အသုံးပြုပြီးဖြစ်ပါသည်။" under Staff code.
    - `edits with PATCH and shows a date refusal with the date formatted`: `driver`; change Joined date → `PATCH /api/admin/staff/<id>/` with no `user` key; 400 `{ joined_on: ["The joined date can't be after this person's first attendance mark (2026-11-03)."] }` → "… mark (Nov 3, 2026)." under Joined date; 400 `{ left_on: ["November 2026 is closed. Its attendance can't change."] }` → that text under Last working day.
    - `links and unlinks a login from the edit form`: `driver` → "No login is linked." → "Link a login" → choose → "Link" → `POST …/link-account/` `{ user: 9 }`; the login shows with "Unlink"; "Unlink" → `POST …/unlink-account/`. A 400 `{ detail: "This login is already linked to another staff member." }` shows that text.
    - `deletes after a confirm`: "Delete" → "Delete U Aung Naing?" → "Delete staff member" → `DELETE …/<id>/` → `onDone` `{ kind: "deleted", … }`.
    - `explains a blocked delete`: 400 `{ detail: "Can't delete this staff member. It is still used by: staff attendance (34).", used_by: { staffattendance: 34 } }` → "This staff member has 34 attendance marks, so the record can't be deleted. Make them inactive instead."; the dialog stays open.
    - `sends one request when Save is pressed twice`: both clicks inside one `act` → one POST.
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run app/admin/faculty/StaffTab.test.tsx app/admin/faculty/StaffFormModal.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement `StaffTab`.**
  - Controls: `SearchBar` (`list.searchLabel`), selects Type (`list.allTypes`, `staffType.*`), Status (`status.active` first as the default, `status.left`, `status.inactive`, `list.allStatuses`), Login (`list.allLogins`, `list.linked`, `list.noLogin`), and "Add staff member" (holds the `returnFocusTo` ref).
  - Request params from `readStaffPageFilters`: `status` `""` → `"active"`, `"all"` → left out.
  - `DataTable` (`caption` `list.caption`, `onRowClick` opens the edit form): Staff code; Name (`displayName`, plus the other language's name when both exist); Position (`displayPosition`); Type; Phone; Login (`list.loginRole` with `roles.<role>`, or `list.noLogin`); Status (`ToneBadge`: active success, left info, inactive neutral, the login badges warning).
  - `Pagination` with `DRF_PAGE_SIZE`; a `role="status"` line for `list.added` / `saved` / `deleted`; loading, 403 and error states.
- [ ] **Step 4: Implement `StaffFormModal`.**
  - React Hook Form + `staffSchema`. Field order: Staff code, Full name, Name in Burmese (optional), Position, Position in Burmese (optional), Staff type, Joined date (default `yangonToday()` on add), Last working day (optional, `form.leftOnHint`), Phone (`form.phoneHint`), Email (optional), Address (optional), Active (checkbox, `form.activeHint`).
  - Add mode: "Fill from a login" select above the fields (`useStaffAccountOptions(open)`, labels `form.loginOption` with `roles.<role>`), `form.fillHint`.
  - Edit mode: a Login section: the linked login (email, role, badges) with "Unlink", or `form.noLinkedLogin` with "Link a login" → options and "Link" (`form.noOptions` when empty). Link and unlink call the API at once and update the form's copy of the row.
  - Delete (edit mode): a confirm view (`form.deleteTitle`, `form.deleteDescription`, "Back", "Delete staff member"); a blocked delete shows `form.deleteBlocked` with `count` from `usedByEntries(err)`'s `staffattendance` entry (R12).
  - Server errors: `apiErrorToFieldErrors`; each field message on its field through `staffMessageText`; messages for fields the form doesn't show, and `detail`, at form level; `genericError` when the error says nothing usable.
  - Double-press guard: a `useRef` in-flight flag set before `mutate`, cleared in `onSettled`; Save disabled while pending and reads "Saving…".
- [ ] **Step 5: Run the tests.** Same command as Step 2. Expected: PASS.
- [ ] **Step 6: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 7: Commit** (plus `frontend/messages/en.json frontend/messages/my.json` only if you added a fallback key).

```bash
git add frontend/app/admin/faculty/StaffTab.tsx frontend/app/admin/faculty/StaffFormModal.tsx \
  frontend/app/admin/faculty/StaffTab.test.tsx frontend/app/admin/faculty/StaffFormModal.test.tsx
git commit -m "admin: staff tab with filters, staff form, login linking and delete" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Attendance tab: Day sheet and Month view

**Files:**
- Modify: `frontend/app/admin/faculty/AttendanceTab.tsx` (replace the stub)
- Create: `frontend/app/admin/faculty/DayView.tsx`, `frontend/app/admin/faculty/MonthView.tsx`
- Test: `frontend/app/admin/faculty/DayView.test.tsx`, `frontend/app/admin/faculty/MonthView.test.tsx`

**Interfaces:**
- Consumes: Task 5's `useStaffDay`, `useSaveStaffDay`, `useStaffMonth`, `useCloseStaffMonth`, `readStaffPageFilters`, `useUnsavedGuard`, `displayName`, `displayPosition`, `toggleStatus`, `markRestPresent`, `stagedEntries`, `dayCounts`, `effective`, `rowErrorKey`, `staffMessageText`, `monthOf`, `shiftMonth`, `monthBounds`, `isAfterMonth`, `formatMonth`, `peopleWithGaps`, `noteSchema`, `MARK_STATUSES`, `MARK_TONES`; `yangonToday`, `formatDay`; `DataTable`, `Modal`, `ToneBadge`, `EmptyState`, `Loading`. Nothing from Task 6's files.
- Produces: `AttendanceTab()`, `DayView()`, `MonthView()`, no props.

- [ ] **Step 1: Write the failing tests.** Same harness as Task 6; today fixed at 2026-12-28 (Yangon). Day fixture: `{ date: "2026-12-28", month_closed: false, rows: [teacherRow (T-001 "Daw Hnin Wai", teaching, status null), driverRow (S-001 "U Aung Naing", non_teaching, status "absent", note "Flat tyre", marked_by { id: 1, full_name: "Daw Thandar Win" })] }`. Month fixture (November 2026): `{ year: 2026, month: 11, closed: false, closed_at: null, closed_by: null, can_close: true, school_days_marked: 21, rows: [{ staff: teacher, present: 19, late: 1, absent: 0, leave: 1, marked: 21, gaps: 0 }, { staff: driver, present: 18, late: 0, absent: 1, leave: 0, marked: 19, gaps: 2 }] }`.
  - `DayView.test.tsx`:
    - `opens today's sheet with one row per person`: request `…/day/?date=2026-12-28`; the "Date" input is `2026-12-28` with `max="2026-12-28"`; groups "Attendance for Daw Hnin Wai" and "Attendance for U Aung Naing", each with Present, Late, Absent, On leave; the driver's "Absent" has `aria-pressed="true"`; "Flat tyre" and "Marked by Daw Thandar Win" shown.
    - `shows counts and marks the rest present`: "Present: 0", "Absent: 1", "Not marked: 1"; "Mark the rest present" → the teacher's "Present" pressed, "Not marked: 0", "1 change not saved".
    - `saves only the changes`: after "Mark the rest present", tap the driver's "Absent" again, "Add note" on the teacher and type "Late bus" → "Save changes" → `PUT …/day/` with body `{ date: "2026-12-28", entries: [{ staff: <teacher id>, status: "present", note: "Late bus" }, { staff: <driver id>, status: null, note: "" }] }` (clearing the mark cleared its note); then `role="status"` "Saved the attendance for Dec 28, 2026." and the unsaved count is gone.
    - `shows a row's refusal next to that row`: 400 `{ detail: "Nothing was saved. Fix the marked rows and try again.", rows: { "<driver id>": "U Aung Naing is inactive. Reactivate them to mark a new day." } }` → the detail in `role="alert"`, "Inactive. Reactivate them to mark a new day." inside the driver's row, staged changes kept.
    - `shows a whole-save refusal in Burmese`: locale `my`; 400 `{ detail: "November 2026 is closed. Its attendance can't change." }` → the Burmese `messages.monthClosed` with `formatMonth(2026, 11, "my")`.
    - `is read-only for a closed month`: `month_closed: true` → "This month is closed. Its attendance can't change."; every mark button disabled; no "Mark the rest present", no "Save changes".
    - `falls back to today for a future or broken date in the URL`: `?tab=attendance&date=2026-12-30` → request `?date=2026-12-28`; the same for `date=junk`.
    - `asks before changing the date with unsaved changes`: stage a change, set Date to `2026-12-21` → "Discard unsaved changes?"; "Keep editing" → still `2026-12-28`, change kept; again, "Discard changes" → request `?date=2026-12-21`, URL contains `date=2026-12-21`.
    - `guides to the Staff tab when nobody is on staff`: `rows: []` → "No staff on this day" and "Go to Staff", which calls `setFilters({ tab: "", view: "", date: "", year: "", month: "" })` so `window.location.search` is `""`.
    - `limits a note to 200 characters`: 201 characters → "Use 200 characters or fewer." and "Save changes" disabled.
  - `MonthView.test.tsx`:
    - `shows the month's figures per person`: `?tab=attendance&view=month&year=2026&month=11` → request `…/month/?year=2026&month=11`; "November 2026"; badge "Open"; "School days marked: 21"; headers `["Name", "Present", "Late", "Absent", "On leave", "Gaps"]`; the driver's row `["U Aung Naing", "18", "0", "1", "0", "2"]`.
    - `defaults to the current month and stops at it`: no year/month → request `?year=2026&month=12`; "Next month" disabled; "Previous month" → request `?year=2026&month=11`, URL `year=2026&month=11`.
    - `closes a month after a confirm`: "Close month" → dialog "Close November 2026?" with "1 person has gaps.", "Payroll will read these figures." and "After you close it, this month's attendance can't change."; confirm → `POST …/month/close/` `{ year: 2026, month: 11 }`; the answer `{ …, closed: true, can_close: false, closed_at: "2026-12-28T04:00:00Z", closed_by: { id: 1, full_name: "Daw Thandar Win" } }` → badge "Closed", "Closed by Daw Thandar Win on Dec 28, 2026", `role="status"` "November 2026 is closed.". With every `gaps: 0`, the dialog says "Everyone is marked on every school day." instead.
    - `explains why a month can't be closed yet`: December 2026, `can_close: false`, `school_days_marked: 19` → "Close month" disabled with "You can close a month on its last day or later."; October 2026 (`?year=2026&month=10`), `can_close: false`, `school_days_marked: 0`, one employed row with zeros → the table, the disabled button and "Nothing is marked in this month yet.".
    - `shows a close refusal`: 400 `{ detail: "This month is already closed." }` → that text in the dialog, which stays open.
    - `guides to the Day sheet for an empty month`: `rows: []` → "Mark today's attendance" and "Open today's sheet", which calls `setFilters({ view: "", date: "", year: "", month: "" })` so the URL is exactly `?tab=attendance`.
    - `switching to Month with unsaved changes asks first` (renders `AttendanceTab` in this file): on the Day view stage a change, press "Month" → the discard dialog; "Keep editing" stays on Day.
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run app/admin/faculty/DayView.test.tsx app/admin/faculty/MonthView.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement `AttendanceTab`.** A labelled group (`attendance.viewLabel`) with two 40 px toggle buttons "Day" / "Month" (`aria-pressed`), bound to `filters.view`; switching away from Day goes through `confirmLeave`.
- [ ] **Step 4: Implement `DayView`.**
  - `today = yangonToday()`; `day = filters.date` when it is a valid date ≤ today, else today. The Date input has `max={today}`; a change goes through `confirmLeave(() => setFilters({ date: value === today ? "" : value }))`.
  - `staged` state (reset when the day changes or after a save); `setDirty(stagedEntries(rows, staged).length > 0)`; a `beforeunload` listener while dirty.
  - Above the list: `day.count` per status and `day.notMarked`, "Mark the rest present" (disabled when nothing is unmarked), the unsaved count, and "Save changes" (disabled when nothing is staged, a note is too long or a save is pending; one request per press via a `useRef` guard).
  - Each row: `displayName`, the staff code and `displayPosition`; a `status.inactive` badge for an inactive person; the group (`day.statusGroup`) of four 40 px buttons with `aria-pressed`, the chosen one in its `MARK_TONES` colour; tapping the chosen one clears status and note; "Add note" / "Edit note" opens an inline input (`day.note`, `noteSchema`); `day.markedBy`; a per-row error from `rowErrorKey`.
  - Closed month: `day.closedBanner` (`role="status"`), buttons disabled, no Save or "Mark the rest present".
  - Errors: `detail` through `staffMessageText` in `role="alert"`; `rows` per row; otherwise `genericError`.
- [ ] **Step 5: Implement `MonthView`.**
  - Month from `filters.year` / `filters.month` when valid and not after the current month, else `monthOf(yangonToday())`. "Previous month" / "Next month" around the `formatMonth` label (R18).
  - Header: `ToneBadge` "Open" (info) or "Closed" (success) with `month.closedBy` (date: `formatDay(yangonToday(new Date(closed_at)), locale)`); `month.schoolDaysMarked` with `month.schoolDaysHint`.
  - `DataTable` (`caption` `month.caption`): Name (`displayName`), Present, Late, Absent, On leave, Gaps (a warning `ToneBadge` when > 0).
  - "Close month" enabled when `can_close`; when not closed and not closable, the reason under it: `messages.closeTooEarly` when today < `monthBounds(...).last`, else `messages.nothingMarked`.
  - The confirm `Modal`: `month.closeTitle`; `month.closeNoGaps` when `peopleWithGaps(rows) === 0`, else `month.closeGaps` with that count; `month.closePayroll`; `month.closeFinal`; Cancel and "Close month" ("Closing…" while pending). A refusal shows through `staffMessageText` and keeps the dialog open.
  - Empty **only when `rows` is empty**: `month.empty.*` with "Open today's sheet". A month with people but nothing marked shows the table, the disabled "Close month" and the `nothingMarked` reason.
- [ ] **Step 6: Run the tests.** Same command as Step 2. Expected: PASS.
- [ ] **Step 7: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 8: Commit** (plus `frontend/messages/en.json frontend/messages/my.json` only if you added a fallback key).

```bash
git add frontend/app/admin/faculty/AttendanceTab.tsx frontend/app/admin/faculty/DayView.tsx frontend/app/admin/faculty/MonthView.tsx \
  frontend/app/admin/faculty/DayView.test.tsx frontend/app/admin/faculty/MonthView.test.tsx
git commit -m "admin: staff attendance tab with day sheet and month closing" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Integration, end-to-end test, PR text

**Files:**
- Create: `frontend/e2e/staff-management.spec.ts`
- Modify if needed: `frontend/app/admin/faculty/page.test.tsx` (Task 8 owns any fix to Task 5's shell fixtures once the real tabs fetch; fix the fixtures, not the shell)
- Local only, never committed: `frontend/playwright.3100.config.ts`

**Interfaces:**
- Consumes: every earlier task, merged into `dev/admin-staff`; the users API (`POST /api/admin/users/` with `{ email, full_name, role }`, `POST /api/admin/users/<id>/deactivate/`); the demo accounts `admin@e2e.zeeqwat.test` and `admin@demo.zeeqwat.test` (password `Demo-pass-2026`).

- [ ] **Step 1: Check the merges.** `git log --oneline -12` on `dev/admin-staff` shows the seven `--no-ff` merges; `git status` is clean.
- [ ] **Step 2: Run every unit check.** Backend (from `backend/`, `POSTGRES_DB=zeeqwat_staff`): the four backend checks with `$PY`. Frontend: `npm test && npx tsc --noEmit && npm run lint && npm run build`. If `app/admin/faculty/page.test.tsx` fails only because a real tab fetches a path its fixtures don't answer, add that path and commit separately (`git add frontend/app/admin/faculty/page.test.tsx`; message `admin: faculty shell tests answer the merged tabs' requests` plus the co-author line).
- [ ] **Step 3: Start a fresh e2e stack on 3100/8100.**
  - Create an empty database `zeeqwat_e2e_staff` with the venv's psycopg (`psql` isn't on PATH; export `POSTGRES_USER` and `POSTGRES_PASSWORD` from `.env` first): `"$PY" -c "import psycopg,os; c=psycopg.connect(dbname='postgres', user=os.environ['POSTGRES_USER'], password=os.environ['POSTGRES_PASSWORD'], host='localhost', autocommit=True); c.execute('DROP DATABASE IF EXISTS zeeqwat_e2e_staff'); c.execute('CREATE DATABASE zeeqwat_e2e_staff')"`.
  - In `backend/`, with `POSTGRES_DB=zeeqwat_e2e_staff` and `FRONTEND_URL=http://localhost:3100`: `"$PY" manage.py migrate`, then `"$PY" manage.py seed_finance`. Expected: the output has the `Staff: demo … closed; north 2 records.` line and contains "Finance is ready.".
  - Start Django in the background with the same environment: `"$PY" manage.py runserver 8100 --noreload`. Start Next in the background in `frontend/`: `BACKEND_URL=http://localhost:8100 npm run dev -- -p 3100`. Note both PIDs.
  - Write `frontend/playwright.3100.config.ts`: import the default config and override `use.baseURL` to `"http://localhost:3100"`.
  - Warm `/login`, `/admin` and `/admin/faculty` once (a `curl` each).
- [ ] **Step 4: Write `staff-management.spec.ts`.**
  - **Conventions** (as in `academic-setup.spec.ts`): `RUN`; `test.use({ actionTimeout: 10_000 })`; `signIn(page, email)` with the right password only; `adminApi(page)` with the CSRF header on unsafe requests; `fitsWidth(page)`; `atPath`.
  - **`school admin keeps staff records and marks and closes attendance`** (as `admin@e2e.zeeqwat.test`, in `try/finally`):
    1. API: `GET staff-attendance/day/` → `today = body.date` (the server's Yangon date). `POST users/` `{ email: "staff-${RUN}@e2e.zeeqwat.test", full_name: "E2E Teacher ${RUN}", role: "faculty" }` → 201.
    2. `/admin/faculty`, "Add staff member": Staff code `D-${RUN}`, Full name `E2E Driver ${RUN}`, Position "Driver", Staff type "Non-teaching staff", Joined date **`2020-01-06`** (so a past month can be marked), Phone `09 400 ${RUN}` → submit. The status reads `Added E2E Driver ${RUN}.` and the row shows "No login".
    3. "Add staff member": "Fill from a login" → `E2E Teacher ${RUN} · staff-${RUN}@e2e.zeeqwat.test · Faculty`; Full name and Email filled. Staff code `T-${RUN}`, Position "Mathematics teacher", Staff type "Teaching staff", Phone `09 555 ${RUN}` → submit. The row shows `staff-${RUN}@e2e.zeeqwat.test · Faculty`.
    4. "Attendance" (Day, today): both people listed. "Mark the rest present"; in `Attendance for E2E Driver ${RUN}` press "Absent", "Add note", type `Flat tyre ${RUN}`; "Save changes" → the "Saved the attendance for …" status. Reload: the driver's "Absent" is pressed with the note; the teacher's "Present" is pressed.
    5. "Month" (current month): the teacher's row reads Present 1, Late 0, Absent 0, On leave 0; the driver's Absent 1. "School days marked" is at least 1, and the driver's Gaps equal it minus 1.
    6. Find the newest open month **before the current one** through the API: from `shiftMonth(monthOf(today), -1)` backwards, `GET staff-attendance/month/?year=&month=` until `closed` is `false` (fail with a clear message before February 2020: the driver joined on 6 January 2020). Call it `target`. Its 1st is always a past day, so this works on the 1st of a month, on weekends and on reruns.
    7. `?tab=attendance&date=<target first>`: press the driver's "Present", "Save changes". Then `?tab=attendance&view=month&year=<y>&month=<m>`: "Close month" → the dialog shows "Payroll will read these figures." → "Close month". The badge reads "Closed" and "Closed by E2E Admin on …" shows.
    8. Back to `?tab=attendance&date=<target first>`: "This month is closed. Its attendance can't change." is visible, the driver's "Present" is disabled, there is no "Save changes".
    - **`finally`** (soft: log a failure, never throw over the flow's own error): as the admin, PATCH every record found with `GET staff/?search=${RUN}` (no `status`, so every status) to `is_active: false` (an edit that keeps `left_on` empty, allowed once months are closed), and `POST users/<id>/deactivate/` for the run's login. Inactive staff leave later runs' Day sheets.
  - **`staff pages fit a phone`**, inside `test.describe("on a phone", () => { test.use({ viewport: { width: 390, height: 844 } }); … })`, read-only, as `admin@demo.zeeqwat.test`: `/admin/faculty` fits once the table shows; the Day view fits, and each of the first row's four mark buttons is at least 40 px tall and inside the viewport; the Month view fits. Nothing is saved.
- [ ] **Step 5: Run the new spec, then the whole suite, then the new spec again.** `cd frontend && npx playwright test --config playwright.3100.config.ts e2e/staff-management.spec.ts`, then `npx playwright test --config playwright.3100.config.ts`, then the first command again (rerun safety). Expected: all green, including `foundation.spec.ts` with 8 unbuilt sections.
- [ ] **Step 6: Stop the two servers this task started** (by PID). Leave the e2e database and report its name.
- [ ] **Step 7: Commit.** Don't add `playwright.3100.config.ts`.

```bash
git add frontend/e2e/staff-management.spec.ts
git commit -m "admin: faculty management end-to-end tests" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 8: Write the slice's PR text** (title `Admin: Faculty Management (staff records and staff attendance)`, base `main`, head `dev/admin-staff`; push and open it only when the owner says so; never merge). The body has a summary; desktop and 390 px screenshots of the Staff tab, the Day sheet and the Month view; the test results; and these notes:
  - **Sai (Finance):** pay from `all_staff_attendance_month` (or `staff_attendance_month`), treat `None` as "not ready", decide how `leave` is paid, point salary rows at `StaffMember` with `PROTECT` (team guide §7c).
  - **Chan (Faculty):** the Profile and Leave mapping in §7c; the stand-in `StaffMember` / `StaffAttendance` tables can go.
  - **Known limitations:**
    - a closed month can't be reopened (owner's decision)
    - a closed month's list can still gain a person with all-zero counts (a record created later with an earlier joined date) or lose one (a record with no marks that was deleted); existing people's figures never change, so payroll should pay only people with `marked > 0` or snapshot the list
    - a deactivated person without a leaving date still appears in later months' figures with gaps, so set the last working day when someone leaves
    - "school days marked" stands in for working days until there is a school calendar
  - **Wave-1 merge note:** the foundation e2e count (8 here) and the `admin-nav.test.ts` built list are set for this slice only; the combined value is fixed at the wave merge, along with the appended `AuditAction` / `audit-format.ts` blocks and the `docs/i18n.md` and team-guide sections.
  - **Each e2e run** closes one more past month in the E2E Test School and leaves two inactive staff records and one deactivated login there.
  - The body ends with the Claude Code line.
