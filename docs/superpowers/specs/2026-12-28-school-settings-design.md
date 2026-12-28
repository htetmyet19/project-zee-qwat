# Admin slice 7: School Settings (school profile and school-wide switches)

**Owner:** Htet Myet (Admin module) · **Status:** approved by the owner 2026-12-28 (with the builder's calls below) · **Wave 1**, built at the same time as Guardians and Faculty Management, on its own branch.

## Why

Other modules need a few facts about the school, and today nobody owns them:
- **Printed documents** (invoices, receipts, payslips, report cards) need the school's name in both languages, its address and its phone. Finance keeps a stand-in `Letterhead` table for this. Its Django admin note says "until the Admin portal has a screen for them".
- **Faculty** needs to know whether attendance is taken once a day or per period. Its portal already reads `attendance_mode: "day" | "period"` from sample data (`frontend/app/faculty/_lib/types.ts`). Chan's old stand-in `SchoolPolicy` held it.
- **Attendance and the timetable** need the school days of the week. The portals hard-code Monday–Friday today (`frontend/app/parents/_lib/sample-data.ts`).

The academic setup spec deferred "School policy (attendance mode, approval switches)" and "Branches / campuses" to this slice. This slice builds the profile and two switches, with one helper teammates call.

## Goals

- **School profile**, edited by the school admin:
  - name in English (the existing `School.name`) and in Burmese
  - address in English and in Burmese
  - phone and email
- **School-wide switches** (each names who reads it):

  | Switch | Values | Default | Read by |
  |---|---|---|---|
  | `attendance_mode` | `day` (once a day) / `period` (per period) | `day` | Faculty (attendance register and portal home) |
  | `school_week` | `mon_fri` / `mon_sat` | `mon_fri` | Faculty (attendance), Timetable (wave 2), Parents and Students (attendance summaries) |

- **Read helpers** in `apps/schools/selectors.py`: `school_settings(school)`, plus `school_days(school)` and `school_profile(school)` (below).
- **Screen** `/admin/settings`: the sidebar's "Settings" item becomes built.
- Every change is audited with `record_audit`.
- **Demo data** for the three demo schools, in its own seed module.

## Non-goals

- **Branches / campuses.** One campus per school (owner's decision).
- **Logos and file uploads.** Printed documents keep the ZeeQwat logo.
- **Finance settings** (`FinanceSettings`: rounding, prefixes, receipt notes, approval limits). Finance keeps its own versioned settings. Nothing moves here.
- **Academic-year settings.** Years and terms already live in academic setup.
- **User preferences** (language, notifications).
- **Holidays and the school calendar.** These come with the Events slice.
- **The timezone as a setting.** It stays fixed at `Asia/Yangon` (`TIME_ZONE` in `config/settings.py`). "Today" is `timezone.localdate()`, as team guide §7a already says.
- **The school name on the login page.** The login page can't know which school a visitor belongs to until they sign in. The name shows after sign-in (profile menu, dashboard, printed documents).

**Deferred switches** (from Chan's `SchoolPolicy` at `3f275ce`, and from the academic spec's deferral table):

| Item | Goes to |
|---|---|
| Branches / campuses | Later, if a school needs them. Not planned |
| `notices_need_approval`, `messages_need_review` | Communication (wave 2), which owns notices and messages |
| `question_papers_enabled`, `past_term_rosters`, `leave_balance_enabled`, `approved_link_hosts` | The module that builds the feature. Add it here only when a second module needs to read it |
| Per-period attendance becoming selectable | Timetable (wave 2) turns it on (see Rules) |
| Holidays, closed days | Events |
| A history of switch changes (which school week applied on a past date) | Later. The audit log keeps the history |

## Anti-goals (a failure even if it "works")

- One school reading or editing another school's settings.
- A module reading a school with no settings row and crashing.
- A second copy of Finance's settings, or a third copy of the school's address.
- A switch that no module reads, or a switch set to a value nothing supports (per-period attendance with no timetable).
- English-only screens, or screens that break on phones.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| A. New fields on `School` | No missing rows: every school has the values. But `School` is the tenancy root that every table points at and the super admin owns (`code`, `is_active`). Mixing in what the school admin edits blurs who owns what, and the table grows with each wave. | Rejected |
| **B. `SchoolSettings` one-to-one with `School`, in `apps/schools/`, created on first save** | One more table. A missing row is possible, so every read goes through a helper that returns defaults. Clear ownership: `School` is identity, `SchoolSettings` is what the school admin edits. Same shape teammates already know (`SchoolPolicy`, `Letterhead`). | **Chosen** |
| C. A key-value table (`school, key, value`) | Flexible, but no types, no choices, no database checks; every reader parses strings. | Rejected |
| D. Versioned rows with `effective_from`, like `FinanceSettings` | Keeps "which week applied on a past date". Too heavy for two switches that rarely change. | Rejected for now |

## Data model (builder's calls, stated for review)

`SchoolSettings` in `backend/apps/schools/models.py`:

| Field | Type | Rules |
|---|---|---|
| `school` | `OneToOneField(School, CASCADE, primary_key=True, related_name="+")` | One row per school; the primary key is the school's id |
| `name_my` | char 200, blank | The school's name in Burmese |
| `address_en`, `address_my` | char 250, blank | |
| `phone` | char 40, blank | Free text (Myanmar numbers come as `09 …` or `+95 …`); trimmed |
| `email` | email, blank | Stored in lower case |
| `attendance_mode` | char, choices `day` / `period`, default `day` | The values match the Faculty portal's existing type |
| `school_week` | char, choices `mon_fri` / `mon_sat`, default `mon_fri` | |
| `updated_at` | auto_now | |

**Rules:**
- **The English name stays on `School.name`.** `/api/auth/me/`, the audit log, Django admin and Finance already read it. The settings API edits it, in the same transaction as the settings row. It is required and at most 200 characters. The school admin can't change `code` or `is_active`.
- **No row until the first save.** The migration (`schools/0002_schoolsettings`) only creates the table. Existing schools need no data step, and a school the super admin adds later works at once. Reads get defaults from the helper. The first PATCH creates the row with `get_or_create` (a race between two first saves ends with one row).
- **`related_name="+"`**, so there is no `school.settings` accessor that raises on a missing row. Code must use `school_settings(school)`.
- **Per-period attendance is locked until Timetable exists.** A constant `PERIOD_ATTENDANCE_READY = False` in `apps/schools/models.py`. While it is `False`, the API refuses `period` with `400 {"attendance_mode": ["Per-period attendance needs the timetable, which isn't built yet."]}`. The Timetable slice flips it to `True` with a one-line change. Django admin and tests aren't locked, so Faculty can test per-period mode on a dev database.
- **Changing the school week applies from now.** Past attendance records aren't changed. A report over a past range uses today's week (limitation; see Deferred).
- **Display rule** (the same as academic setup): show `name_my` / `address_my` when the language is Burmese and the value isn't blank; otherwise the English value.
- **Super admin's Django admin:** register `SchoolSettings` as its own admin (list: school, attendance mode, school week). No inline on `SchoolAdmin`, so `related_name="+"` causes no trouble.

## API (school admins only: 401 signed out, 403 other roles and the super admin)

| Endpoint | Purpose |
|---|---|
| `GET /api/admin/school-settings/` | The signed-in admin's school settings. Defaults when there's no row |
| `PATCH /api/admin/school-settings/` | Change any of the fields below. Partial |

- **A single object, no id in the URL.** The view always loads `request.user.school`, so there is no way to address another school (stronger than a 404).
- Body and response fields: `name`, `name_my`, `address_en`, `address_my`, `phone`, `email`, `attendance_mode`, `school_week`. Read-only in the response: `code`, `updated_at` (null before the first save), and `period_attendance_ready` (so the screen can disable the option).
- Errors use the existing DRF field shape: `400 {"field": ["message"]}`.
- **Audit:** one action, `school_settings.updated` (add it to `AuditAction`). `changes` holds the changed fields only, including `name`. A PATCH that changes nothing writes no entry. The target is the settings row, so `target_id` is the school's id.
- Implementation: a `RetrieveUpdateAPIView` in `apps/schools/api.py` with `IsSchoolAdmin`, `http_method_names = ["get", "patch", "head", "options"]`. One line in `config/urls.py`.

**`/api/auth/me/`:** `school` gains `name_my` (`{id, name, name_my}`), read through `school_settings`. Additive: no existing client breaks. Then every portal can show the Burmese name with the display rule.

## Read helpers (the shared contract, `apps/schools/selectors.py`)

| Helper | Returns |
|---|---|
| `school_settings(school) -> SchoolSettings` | The saved row, or an **unsaved** row with the defaults. Never `None`, never writes. Don't call `.save()` on it; the admin screen saves. |
| `school_days(school) -> tuple[int, ...]` | Weekday numbers as in `date.weekday()` (Monday = 0): `(0, 1, 2, 3, 4)` or `(0, 1, 2, 3, 4, 5)`. Holidays are not included (Events, later). |
| `school_profile(school) -> dict` | `{"name": {"en", "my"}, "address": {"en", "my"}, "phone", "email"}`. Each Burmese value falls back to the English one. The same shape as Finance's `letterhead(school)`, so Finance can switch with a one-line change. |

```python
from apps.schools.selectors import school_days, school_settings

if school_settings(request.user.school).attendance_mode == "day":
    ...                                   # one register per class per day
if day.weekday() not in school_days(request.user.school):
    ...                                   # no attendance on this day
```

Documented in a new **team guide §7d "School settings: use the helpers"** (Guardians and Faculty Management take their own subsections). It says: read settings only through these helpers; ask the Admin owner for a new switch rather than adding a table of your own.

## Screens (Admin portal; bilingual; work at 390 px)

**`/admin/settings`** (`frontend/app/admin/settings/`), school admin only. Two cards, each with its own Save button, both PATCH the same endpoint:
1. **School profile:**
   - name (English, required) and name in Burmese
   - address in English and in Burmese
   - phone and email
   - the school code, read-only
   - a hint: "Shown on printed documents such as receipts and report cards."
2. **School rules:**
   - attendance mode: radio "Once a day" / "Per period". "Per period" is disabled with "Needs the timetable (coming soon)" while `period_attendance_ready` is false.
   - school days: radio "Monday to Friday" / "Monday to Saturday", with a hint that it applies from today.

Other details:
- RHF + Zod schema in `frontend/lib/school-settings-form.ts` (like `academic-forms.ts`), with server field errors mapped onto the form.
- A success toast after each save. Saving invalidates the `me` query, so the profile menu shows a new name.
- Strings live in their own block, `admin.schoolSettings`, in both message files. The nav label `nav.settings` already exists.
- One column at 390 px; radios stack.
- Shared components: `FormInput`, `Loading`, `EmptyState` (load error with Retry).
- The Admin dashboard header uses the display rule for the school name (an Admin-owned file).

## Demo data (`_demo_settings.py`)

`backend/apps/accounts/management/commands/_demo_settings.py`, `seed_settings(demo, north, e2e)`. It uses `update_or_create`, so it is idempotent. `seed_demo` calls it with one import and one call line, after the accounts block.

| School | Profile | Switches |
|---|---|---|
| Demo Private School | Burmese name `ဇီးကွက် နမူနာကျောင်း`, address "Sample Street, Yangon" / `နမူနာလမ်း၊ ရန်ကုန်`, phone `09 000 000 000`, email `office@demo.zeeqwat.test` (the same values as Finance's letterhead seed, so receipts look the same before and after Finance switches) | day, Monday–Friday |
| North Demo School | Burmese name and address, its own phone and email | day, **Monday–Saturday** (shows that each school has its own settings) |
| E2E Test School | reset to blank profile and defaults on every run, so the e2e test can edit and repeat | day, Monday–Friday |

The Burmese values go on the native-review list. `seed_bulk` is not touched.

## Testing

- **Backend (tests first)**, `backend/tests/test_school_settings.py`:
  - helpers: defaults with no row and no write; the saved values once a row exists; `school_days` for both weeks; `school_profile` fallbacks; school isolation
  - API: 401 / 403 (faculty, finance, super admin); GET with no row; the first PATCH creates the row; the name is saved to `School.name`
  - validation: blank name, bad email, unknown choice, `period` refused while locked and accepted when the constant is patched to `True`
  - `code` and `is_active` can't be changed
  - two schools stay separate
  - audit: one entry with only the changed fields, none for a no-op PATCH
  - `me` includes `name_my`
  - running the seed twice gives the same result
- **Frontend:**
  - Vitest for the Zod schema and the error mapping; a page test for the disabled "Per period" option; update `admin-nav.test.ts` (Settings built)
  - e2e `school-settings.spec.ts` on the E2E school: edit both names and the phone, switch to Monday–Saturday, reload and see the values kept, and check the audit log entry. Plus a 390 px check.

## Wave-1 coordination

Guardians and Faculty Management are being built **at the same time** on other branches. To keep merges clean:
- **Own files:** the `apps/schools/` additions, the seed module `_demo_settings.py`, the `frontend/app/admin/settings/` folder, the `admin.schoolSettings` message block, and team guide §7d.
- **Mark only the Settings nav item built** (`admin-nav.ts` and its test). Faculty Management marks `faculty`; when merging, keep both.
- **Shared files get one-line, append-only hooks:**
  - `config/urls.py` (one path)
  - `seed_demo.py` (one import and one call)
  - `AuditAction` (one line) and `lib/audit-format.ts` (one action, and the new field names `address_en`, `address_my`, `attendance_mode`, `school_week`)
  - the `audit.actions` / `audit.fields` labels
  - `SchoolSummarySerializer` (one field) and the `Me` type in `types/api.ts`
- Expect small conflicts on adjacent lines in these files and the message JSON. Resolve them by keeping both sides. The messages-parity test catches a lost key.
- **Don't edit Finance code.** See "Open for the team".

## Open for the team

- **Sai (Finance):** `Letterhead` duplicates the school profile. Proposal: in a Finance PR, make `letterhead(school)` return `school_profile(school)`, then retire the `Letterhead` model, its Django admin registration and its seed row. Until then, Finance keeps printing from its own table. The demo values match, so nothing looks different.
- **Chan (Faculty):** read `attendance_mode` and `school_days` from the helpers when the Faculty backend lands. The values `day` / `period` match your portal's type.
- **Owner:** should `ProfileMenu` (shared layout) also use the Burmese name? It is a one-line change. This slice leaves it unless the owner says yes.
- Burmese labels for the new terms (school profile, attendance mode, once a day, per period, school days) go on the `docs/i18n.md` "please check" list.
