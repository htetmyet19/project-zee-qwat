# Admin slice 6: Faculty Management (staff records and daily staff attendance)

**Owner:** Htet Myet (Admin module) · **Status:** approved by the owner 2026-12-28 (with the builder's calls below; "no reopening of a closed month in this slice" confirmed) · **Starts from:** `main` at `ede0600`. Nothing blocks it. It is built in **wave 1**, in parallel with Guardians & parent links and School Settings, each on its own branch (see "Wave-1 coordination" below).

## Why

Two teammates are waiting for staff data:
- **Finance** (Sai). Payroll (Finance PR 3) needs a staff record for every person it pays, and approved monthly staff attendance. Sai's early scaffold (`faculty.Staff` and a monthly `StaffAttendance` with `approved`, in commit `c4cd9b2`) shows what payroll expects: a staff code, a bilingual position, an active flag, and month figures it may trust.
- **Faculty** (Chan). The teacher portal's Profile page shows a staff record (staff code, name in both languages, joined date, phone, email, address). Its Leave page shows the teacher's own attendance. Chan's stand-in tables (`StaffMember`, `StaffAttendance` in commit `3f275ce`) were waiting for Admin's real ones.

The Admin docs say "Admin owns staff". The academic setup spec deferred "staff records (non-teaching staff, staff code, position) and staff attendance" to this slice. It builds Admin component **1.4 Faculty Management**: one record per staff member, teaching or not, and a daily attendance sheet the school admin marks and closes each month.

## Goals

- **Staff records** for teaching and non-teaching staff:
  - staff code (unique per school), full name, optional Burmese name
  - position, with an optional Burmese position
  - staff type: teaching or non-teaching
  - joined date, optional leaving date (the last working day)
  - phone, optional email, optional address
  - an active flag
  - an **optional link to one login**: a faculty, finance or school_admin user of the same school that no other staff record uses. Drivers, cleaners and guards usually have no login.
- **Teacher allocation doesn't change.** `TeachingAssignment.teacher` and `Section.class_teacher` keep pointing at the `User`. The staff record links the person to their login; `staff_for_user` goes from login to record.
- **Daily staff attendance:**
  - The school admin marks each active staff member **present, late, absent or on leave** for a day, with an optional note.
  - "Mark the rest present" fills every unmarked row in one tap. The admin then changes the exceptions and saves.
  - The admin **closes a month** when it is final. Every change to a closed month is refused.
- **Payroll reads closed months only.** The month helpers return figures only for a closed month and `None` for an open one. `month_is_closed` says which.
- **Read helpers for teammates** (list below), documented in a new `docs/team-guide.md` §7c.
- **Screens:** `/admin/faculty` (the sidebar's "Faculty" item becomes built) with a Staff tab and an Attendance tab. School admins only, bilingual, works at 390 px, every change audited with `record_audit`.
- **Demo data** in its own seed module, called from `seed_demo`.

## Non-goals (later slices)

Out of scope by the owner's decision: leave requests, leave types and balances; salaries and payroll; staff self check-in; timetable and substitutions; staff documents.

| Not in this slice | Goes to |
|---|---|
| Leave requests, leave types, leave balances | A later Admin slice. Faculty's `/faculty/leave` keeps sample data for requests and balances until then |
| Salaries, payroll runs, payslips | Finance PR 3 (Sai). It reads closed months through the helpers |
| Staff self check-in, arrival times | Later. Faculty's `checked_in` field stays `null` |
| Timetable periods and substitutions | Wave 2 (Timetable) |
| Staff documents and photos | Later |
| A teacher's "contact correction" request from the Faculty profile | Wave 2 (Communication / the Admin inbox) |
| Reopening a closed month | Later, together with payroll (see "Open for the team") |
| Half days, overtime | Later |
| A school calendar (working days, holidays) | Not decided. School Settings may add one. Until then "school days marked" stands in (see Month view) |
| Dashboard "Total teachers" and "Total staff" from staff records | After wave 1 merges. They count user accounts by role today, in a shared file |
| Teacher allocation pointing at staff records | Not planned. Allocation stays on `User` |
| Excel import and export | Later |
| A campus per staff member | Not needed: one campus per school (School Settings decision) |

## Anti-goals (a failure even if it "works")

- Any staff record or attendance mark visible or writable across schools, including linking another school's login.
- One login linked to two staff records, or a student or parent login linked to a staff record.
- Any change to a closed month, by any path: the API, a save that races the close, or the demo seed.
- Payroll reading an open month. The helpers must not offer figures that can still change.
- Losing history: deleting a staff member who has attendance, or rewriting a closed month.
- A mark on a day the person wasn't employed, or on a future day.
- Teammates querying the staff tables directly instead of using the helpers.
- A staff member's phone or address shown to anyone but school admins (this slice has no other reader).
- Changes to the academics app or its helpers.
- English-only screens, or screens that break on phones.

## Approaches considered

**Where the staff record lives**

| Approach | Trade-off | Decision |
|---|---|---|
| A. A profile on `User` (Chan's stand-in: `StaffMember.user` required) | Simple for teachers. But a driver or cleaner would need a login and an email just to be paid. | Rejected |
| B. A school record with an optional linked login | Same shape as `Student`. Non-teaching staff need no login. Payroll and attendance attach to the record. | **Chosen by the owner** |

**How monthly figures become final**

| Approach | Trade-off | Decision |
|---|---|---|
| A. Monthly totals typed by the admin (Sai's scaffold: `working_days`, `unpaid_leave_days`, `approved`) | Easiest for payroll. No daily record, so nothing to check the totals against. | Rejected: the owner chose daily marking |
| B. Daily marks, plus a "month closed" row per school and month | Figures are computed from the marks. A closed month can't change, so the computed figures are stable. | **Chosen by the owner** |
| C. Daily marks, plus a copy of each person's totals taken at close | Payroll reads one row per person. But the copy can drift from the marks, and it is a second source of truth. | Rejected |

**App name (builder's call): `backend/apps/staff/`, not `faculty/`**
- "Faculty" already names Chan's teacher portal (`frontend/app/faculty`, the `faculty` messages namespace, and its future backend app). A `faculty` app owned by Admin would confuse everyone.
- The records include non-teaching staff, who aren't faculty.
- Sai's scaffold used the label `faculty`, but it never reached `main`, so nothing depends on it.
- The model is `StaffMember`, not `Staff`: "staff" is a group noun, and its plural reads badly in code and in DRF messages. The `User` reverse name is `staff_record`, like `student_record`. It doesn't clash with Chan's stand-in name `staff_member`.

## Data model (builder's calls, stated for review)

Every model has a `school` foreign key. Views use `SchoolScopedMixin` (through `AuditedSchoolViewSet` where it fits). Serializers extend the fail-closed `SchoolScopedSerializer`, keep `school` read-only, and scope every related field to the user's school.

| Model | Fields | Rules |
|---|---|---|
| `StaffMember` | school, staff_code, full_name, name_my (optional), position, position_my (optional), staff_type (`teaching` / `non_teaching`), joined_on, left_on (optional), phone, email (optional), address (optional), is_active, user (OneToOne to `User`, nullable, `SET_NULL`, `related_name="staff_record"`), created_at | staff_code trimmed, at most 20 characters, unique per school (exact match, like `admission_no`); left_on ≥ joined_on; joined_on can't move after the person's first mark, and left_on can't move before their last mark; phone required, digits, spaces, `+` and `-` only (the form turns Burmese digits into 0–9 before sending); a linked user must be an active faculty, finance or school_admin user of the same school and not linked to another record; sorted by full name, then staff code |
| `StaffAttendance` | school, staff (`PROTECT`), date, status (`present` / `late` / `absent` / `leave`), note (optional, at most 200 characters), marked_by (User, nullable, `SET_NULL`), updated_at | **unique (staff, date)**; index (school, date); school equals the staff member's school (set by the server); the date is inside the person's employment (`joined_on ≤ date ≤ left_on`, an empty left_on meaning no end); the date isn't in the future; the month isn't closed; a **new** mark needs an active staff member (so an inactive person's existing marks can still be corrected in an open month); a note needs a status |
| `AttendanceMonthClose` | school, year, month (1–12), closed_at, closed_by (User, nullable, `SET_NULL`) | **unique (school, year, month)**; check constraint month 1–12; **a row exists only for a closed month**; no update or delete through the API |

**Why these choices**
- **Name, phone and email live on the staff record, not only on the login.** Staff without logins need them, and payroll needs one place to read them. Nothing is copied back and forth. The create form can fill them from a chosen login, once.
- **Status values** match Chan's stand-in (`present | late | absent | leave`), so the Faculty Leave page needs no mapping. The screen label for `leave` is "On leave".
- **Staff type and login role are independent.** A teacher usually has a faculty login, but the app doesn't enforce it: a school admin may also teach, and a part-time teacher may have no login.
- **Leaving and deactivating are separate**, as for students. Setting `left_on` doesn't clear `is_active`. Status shown on screens: **Inactive** if `is_active` is false; else **Left** if `left_on` is before today; else **Active**.
- **A linked login whose role later changes** (for example from faculty to parent in User Management) keeps its link. The staff list shows a "Login role changed" warning so the admin can unlink it. Blocking the role change would mean editing the shared `accounts` app.

**History and deletes**
- `StaffAttendance.staff` uses `PROTECT`. A staff member with marks can't be deleted. The API answers `400 {"detail": "Can't delete this staff member. It is still used by: staff attendance (34).", "used_by": {...}}` from the existing `protected_detail`. A staff member with no marks can be deleted.
- Later tables that point at a staff member (Finance's salary rows, Timetable) must use `PROTECT` too.
- Closed months can't be reopened or edited (see "Open for the team").

**How "closed" is enforced**
- Every write to marks and every close runs in one transaction that **locks the school row first** (`select_for_update`), as `set_current_year` already does. A save and a close for the same school therefore run one after the other. A save that waited for a close sees the close row and is refused.
- The check sits in the service layer (`apps/staff/services.py`). Views, the seed and any future import call the same services. The Django admin registers `AttendanceMonthClose` and `StaffAttendance` read-only.

Apps: `backend/apps/staff/` (models, services, selectors, serializers, api, urls, admin). Every create, update, delete, link, unlink, mark and close is recorded with `record_audit`.

### Burmese names: the same display rule

- `name_my` and `position_my` are optional and never unique.
- **The UI shows the Burmese value when the language is Burmese and it isn't blank; otherwise the English one.** The staff table and form may show both names side by side, as the student list does.

## API (under `/api/admin/`, school admins only: 401 signed out, 403 other roles)

| Endpoint | Purpose |
|---|---|
| `staff/?search=&staff_type=&status=&login=&page=` (list, create, retrieve, update, delete) | Staff records. `search` matches name, Burmese name, staff code, phone and position. `status` is `active`, `left` or `inactive` (the rule above). `login` is `linked` or `none`. Paginated, 20 per page, by name |
| `POST staff/{id}/link-account/` with `{user}` · `POST staff/{id}/unlink-account/` | Link or unlink a login. Unlinking keeps the record |
| `GET staff/account-options/` | Active faculty, finance and school_admin logins of this school that no staff record uses, with name, email and role |
| `GET staff-attendance/day/?date=YYYY-MM-DD` | The day sheet (default today): `{date, month_closed, rows: [{staff, status, note, marked_by, updated_at}]}`. Rows are the staff active and employed on that day (`active_staff`) **plus** anyone already marked that day, so a mark never disappears from view. Teaching staff first, then non-teaching, each by name |
| `PUT staff-attendance/day/` with `{date, entries: [{staff, status, note}]}` | Save the day in one transaction. `status: null` clears a mark. Unchanged entries are skipped. One bad entry refuses the whole save, with errors per entry. Returns the fresh day sheet |
| `GET staff-attendance/month/?year=&month=` | The month view: `{year, month, closed, closed_at, closed_by, can_close, school_days_marked, rows: [{staff, present, late, absent, leave, marked, gaps}]}` |
| `POST staff-attendance/month/close/` with `{year, month}` | Close the month. Returns the month view |

**Response details**
- A staff row carries `id, staff_code, full_name, name_my, position, position_my, staff_type, joined_on, left_on, phone, email, address, is_active, status, user, created_at`. `user` is `{id, email, full_name, role, is_active}` or `null`, so the screen can warn about an inactive login or a changed role.
- `user` may be sent on **create**, with the same rules as link-account. On update it is read-only: use link and unlink.

**Refusals (`400 {"detail": ...}`)**
- Save: "November 2026 is closed. Its attendance can't change." · "You can't mark a day in the future." · "{name} wasn't on staff on this day." · "{name} is inactive. Reactivate them to mark a new day." · duplicate staff in one save.
- Close: "This month is already closed." · "You can close a month on its last day or later." · "Nothing is marked in this month yet."
- Staff edit: "The joined date can't be after this person's first attendance mark ({date})." and the same for the leaving date. "Staff code {code} is already used." (also for two requests that race).
- Another school's ids return 404 (for a staff id inside `entries`, the scoped field returns a 400 field error). The plan's API contract has every field, default and message.

**URLs (builder's call):** the staff app has its own `apps/staff/urls.py` with its own router. `config/urls.py` gains **one line**, `path("api/admin/", include("apps.staff.urls"))`, before the existing admin router. This keeps the shared URL file to a one-line hook.

**Audit actions** (added to `AuditAction` under one comment heading, `# Faculty management (admin slice 6)`):
- `staff.created`, `staff.updated`, `staff.deleted`, `staff.account_linked`, `staff.account_unlinked`
- `staff_attendance.created`, `staff_attendance.updated`, `staff_attendance.deleted`: one entry per changed mark, with `date`, `status` and `note` before and after. A school of 30 staff writes about 30 entries a day; unchanged rows write none.
- `staff_attendance.month_closed`, target the `AttendanceMonthClose` row, changes `{year, month}`.

## Read helpers for other modules (the shared contract)

`apps/staff/selectors.py`. Every helper filters by school. "Today" is `timezone.localdate()` (Asia/Yangon). Month counts are a dict: `{"present", "late", "absent", "leave", "marked"}`, where `marked` is their sum. Days at work = `present + late`.

**Asked for by the owner**
- `staff_for_user(user) -> StaffMember | None`: the record linked to this login, or `None`. Returned even if the record is inactive; callers check `is_active`.
- `active_staff(school, on_date=None) -> QuerySet[StaffMember]`: active staff employed on `on_date` (default today): `is_active` and `joined_on ≤ D` and (no `left_on` or `D ≤ left_on`). By name. With a date, `is_active` still counts. Past marks of people deactivated since stay in every month count.
- `staff_attendance_month(staff, year, month) -> dict | None`: that person's counts for a **closed** month; `None` while the month is open.
- `month_is_closed(school, year, month) -> bool`.

**Added by the builder (justified)**
- `all_staff_attendance_month(school, year, month) -> list[tuple[StaffMember, dict]] | None`: counts for everyone in one query, `None` while open. It lists each person employed on at least one day of the month, or marked in it, with zeros where nothing was marked; `is_active` is ignored. *Why:* payroll runs for the whole school at once, and calling `staff_attendance_month` per person would be one query per person.
- `closed_months(school) -> list[tuple[int, int]]`: `(year, month)` pairs, newest first. *Why:* payroll's month picker shows only months it may pay.
- `attendance_for_staff(staff, start=None, end=None) -> QuerySet[StaffAttendance]`: one person's marks, newest first, closed or not. *Why:* Faculty's Leave page shows the teacher's own attendance. It may show open months; only payroll is limited to closed ones. Faculty can label a month "not final yet" with `month_is_closed`.

All helpers raise `ValueError` for a month outside 1–12. They're documented in the team guide §7c, with a **Finance note** (pay only from `all_staff_attendance_month` or `staff_attendance_month`; treat `None` as "not ready"; decide how `leave` is paid until leave types exist; point salary rows at `StaffMember` with `PROTECT`) and a **Faculty note** (Profile maps straight from `staff_for_user`: `name.en`/`name.my` from `full_name`/`name_my`, `status` active/inactive from `is_active`, `joined_on`, `phone`, `email`, `address`; a teacher without a record sees "Ask the school office to add your staff record"; Leave page attendance from `attendance_for_staff`, `checked_in` stays `null`).

## Screens (Admin portal; bilingual; work at 390 px)

**`/admin/faculty`** (the sidebar's "Faculty" item becomes built). Title "Faculty and staff". Two tabs; the tab, the filters, the date and the month live in the URL (`?tab=attendance&view=month&year=2026&month=11`), like the academics page.

1. **Staff**
   - Search box and filters: type (all / teaching / non-teaching), status (active by default / left / inactive / all), login (all / linked / no login).
   - A table: staff code, name (display rule), position, type, phone, login (email and role, or "No login"), status badge. Badges: "Left", "Inactive", "Login inactive", "Login role changed".
   - "Add staff member" opens a form with every field. Joined date defaults to today. An optional "Fill from a login" picker fills name, phone and email and links that login on save.
   - A row opens the edit form, which also shows the login with "Link a login" or "Unlink". The picker lists only `account-options`.
   - Delete appears only in the edit form, behind a confirm. A refusal shows the API's "still used by" message.
2. **Attendance**, with a Day / Month switch.
   - **Day.** A date picker (today by default, no future dates). One row per person: name, code and position, then four toggle buttons (Present, Late, Absent, On leave). Tapping the chosen button again clears it. "Add note" opens a short note field. Above the list: counts per status plus "Not marked", and **"Mark the rest present"**. Changes are staged; **"Save changes"** sends them, and leaving the day with unsaved changes asks first. For a closed month the sheet is read-only, with a "This month is closed" banner. On a phone the four buttons wrap under the name and stay 40 px tall.
   - **Month.** A month picker (current month by default). An Open or Closed badge ("Closed by {name} on {date}"). "School days marked: N". A table per person: present, late, absent, on leave, gaps. **Gaps** are school days marked (days on which anyone was marked) when this person was employed but not marked. Without a school calendar this is the honest stand-in for "working days".
   - **"Close month"** is enabled when `can_close` is true. Its confirm dialog says how many people have gaps, that payroll will read these figures, and that the month can't be changed afterwards.
- Names and positions follow the display rule in every list and label. Status badges use `ToneBadge` with text: present success, late warning, absent error, on leave info.
- The screens reuse the shared components (DataTable, Modal, FormInput, ToneBadge, SearchBar, Pagination, EmptyState, Loading, useUrlFilters). Empty states guide the order: "Add your first staff member", then "Mark today's attendance".
- Code: `frontend/app/admin/faculty/` (page and tab components), `frontend/services/staff.ts`, `frontend/lib/staff-forms.ts` (Zod schemas), `frontend/lib/staff-helpers.ts` (display rule, status, month maths), `frontend/types/staff.ts`. Strings in their own namespace, `admin.staff`.

## Demo data (`_demo_staff.py`)

A new module, `backend/apps/accounts/management/commands/_demo_staff.py`, with `seed_staff(demo, north, *, stdout)`. It runs its own transaction and turns an `IntegrityError` into a `CommandError`, so `seed_demo` gains only one import and one call, after the academic data.

For Demo Private School:
- **teacher1–4**: staff codes T-001 to T-004, teaching, positions from the subjects they teach (e.g. "Mathematics teacher"), Burmese names and positions, joined dates between 2019 and 2024, linked to their logins.
- **Finance users**: `finance@` (created by `seed_demo`) gets F-001, linked. `manager@` and `cashier@` (created by `seed_finance`) get F-002 and F-003 **when those accounts exist**. Because `seed_finance` runs `seed_demo` before it creates them, run `seed_demo` once more after a fresh `seed_finance` to give them records. The seed's printed summary says so.
- **Without logins:** a driver, a cleaner and a security guard (non-teaching), a part-time art teacher (teaching, no login), and a former cleaner who left on the last day of the month before last (shows the "Left" badge and the filters).
- **Attendance**, relative to today:
  - The **previous month**: every Monday to Friday marked for everyone employed. Mostly present, with a fixed pattern of a few late, absent and on-leave days (no randomness). Then **closed**, by `admin@demo`.
  - The **current month**: Monday to Friday from the 1st to yesterday, mostly present, a couple late. Left **open**. Today stays unmarked, so the demo can show "Mark the rest present".

North Demo School gets two non-teaching staff without logins and no attendance, to show isolation. The E2E Test School gets nothing; its tests create their own.

**Idempotent:**
- Staff are matched by (school, staff_code) and refreshed. A login is linked only if the record has none and the login isn't linked elsewhere.
- Marks are created only where none exist, so an admin's changes are kept.
- A closed month is never touched. The previous month is closed only if it has marks and isn't closed yet.
- `seed_bulk` accounts are not given staff records.

## Testing

- **Backend** (pytest, tests first), in new files `test_staff_models.py`, `test_staff_api.py`, `test_staff_attendance_api.py`, `test_staff_selectors.py` and `test_seed_staff.py`:
  - staff code unique per school, also when two requests race
  - date rules: left ≥ joined; joined and left can't cut off existing marks
  - link rules: allowed roles, same school, active, one login per record and one record per login (also racing), unlink keeps the record, create with `user`
  - marks: unique (staff, date); no future date; inside employment; new mark needs an active person, an existing one can be corrected; note needs a status; clear with `null`; one bad entry refuses the whole save
  - close: refused before the last day, when empty, when already closed; every later save, clear or staff-date edit into that month is refused; **a save racing a close** is refused after the close wins
  - PROTECT delete returns 400 with `used_by`
  - every endpoint: school isolation (404) and roles (401 signed out, 403 for finance, faculty and the others)
  - audit entries for every action, and none for unchanged marks
  - every helper: `None` for open months, counts for closed ones, employment and `is_active` rules on dates, the one-query school helper, school isolation
  - the seed: idempotent, links, closed previous month untouched on a second run
- **Frontend:** Vitest for the Zod schemas (phone, dates, Burmese digit conversion), the display rule, the status rule, the "mark the rest present" logic and month maths, plus page tests for both tabs.
- **E2E** (`e2e/staff-management.spec.ts`; not `faculty.spec.ts`, which is Chan's): create a non-teaching staff member; create a faculty login through the users API with an email unique to the run, then a teaching staff member linked to it; mark today with "Mark the rest present" and one absence with a note; check the month counts; mark one day in the newest **open** past month (the test asks the API which one, so reruns on the same database still pass) and close it; check that day is read-only. Plus a 390 px check.

## Wave-1 coordination

Guardians & parent links and School Settings are designed and built **at the same time**, on separate branches. To keep the merges simple, this slice:
- keeps its **strings** in their own namespace, `admin.staff`, in `en.json` and `my.json`;
- puts its **team-guide text** in a new subsection, **§7c "Staff data: use the helpers"**, after the existing §7a (Guardians is expected to take §7b);
- puts its **seed** in its own module (`_demo_staff.py`) and its tests in their own files;
- marks **only its own nav item** (`faculty`) as built. The foundation e2e's count of unbuilt items (now 9) changes in every wave-1 branch; it is **set once at merge time**, not in this branch;
- touches shared files only with hooks:
  - `backend/config/settings.py`: one line, `"apps.staff"`
  - `backend/config/urls.py`: one include line
  - `seed_demo.py`: one import and one call
  - `frontend/lib/admin-nav.ts`: `built: true` on one item
  - `backend/apps/audit/models.py` and `frontend/lib/audit-format.ts`, plus the `audit.actions` and `audit.fields` labels in both messages files: new entries in their own block. Guardians will add a block in the same places, so expect a small, mechanical conflict there at merge
  - `docs/i18n.md`: one line in the "please check" list
- doesn't change `types/api.ts`, the dashboard, academics or students.

## Open for the team

- **Builder's calls, approved by the owner (2026-12-28):**
  - App `staff` with model `StaffMember`, rather than `faculty`.
  - **No reopening of a closed month** in this slice. A wrongly closed month can only be fixed by a developer. The alternative is an audited "Reopen" for school admins, refused once payroll has used the month; it fits better when Finance PR 3 exists.
  - Close only on or after the month's last day, and not for an empty month. Gaps warn but don't block, because there is no school calendar.
  - No marks on future days, so planned leave waits for leave requests.
  - Phone is required for every staff member, as decided. Some cleaners or guards may have no phone; making it optional is a one-line change.
  - The optional address field was added because the Faculty profile shows it.
  - Status value `leave` (Chan's stand-in) instead of `on_leave`.
- **Sai (Finance):** confirm payroll reads `all_staff_attendance_month`, treats `None` as "not ready", and how it pays `leave` days until leave types exist. Your salary table points at `StaffMember` with `PROTECT`.
- **Chan (Faculty):** confirm the Profile and Leave mapping in §7c. Your stand-in `StaffMember` and `StaffAttendance` go away; Admin uses numeric ids, as with the academic tables.
- **Burmese:** labels for the new terms (staff, staff code, position, teaching / non-teaching staff, joined date, last working day, on leave, close month, school days marked, gaps) go on the `docs/i18n.md` "please check" list. The Burmese names and positions in the demo data need a native speaker's check.
