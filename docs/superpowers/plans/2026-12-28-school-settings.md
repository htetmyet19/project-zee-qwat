# Admin Slice 7 (School Settings) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the school admin one page, `/admin/settings`, to edit the school profile (names, address, phone, email) and two school-wide switches (`attendance_mode`, `school_week`). Give teammates three read helpers that never fail on a school with no settings row.

**Architecture:**
- Backend: a `SchoolSettings` row, one-to-one with `School`, in `backend/apps/schools/`. Nothing is created until the first save. Every read goes through `apps/schools/selectors.py`, which returns an unsaved row with the defaults when none exists. One single-object API view (`GET`/`PATCH /api/admin/school-settings/`) always works on `request.user.school`. It saves the English name on `School.name` and the rest on the settings row in one transaction, and writes one audit entry listing the changed fields.
- `/api/auth/me/` gains `school.name_my`.
- Frontend: one page with two cards (profile, rules). Each card has its own React Hook Form + Zod form and PATCHes only its own fields.
- Two tracks run in parallel against the **HTTP contract** below: backend (Tasks 1 → 2) and frontend (Tasks 3 → 4). Task 5 integrates the slice.

**Tech Stack:** Django 5.2 + DRF 3.18, PostgreSQL, drf-spectacular, pytest. Next.js 16.5.3 App Router, TanStack Query 5, React Hook Form + Zod 4, next-intl. Vitest (jsdom) and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-school-settings-design.md`. It is binding, including its builder's calls and its "Open for the team" section. The owner approved it on 2026-12-28.

**Revision: pre-flight fixes (2026-12-28).** These apply `.superpowers/sdd/2026-12-28-school-settings/preflight-review.md`:
- **I-1:** Task 3's `docs/i18n.md` entry now lists the exact Burmese strings that Task 1 seeds.
- **I-2:** the reverse-accessor check now asserts on the `School` class, not on an instance.
- **I-3:** a whitespace-only `name` and a `null` `phone` are added to the API's invalid-value tests.
- **Minors:**
  - `name` validated data is flattened before the service call (M-1).
  - The settings row is saved even when only `name` changes (M-2).
  - The model lower-cases `email` on every save, Django admin included (M-3).
  - The seed writes run in one transaction (M-4).
  - `config/urls.py` gets one import and one path (M-5).
  - `get_client_ip` comes from `apps/audit/request.py` (M-6).
  - The e2e test opens `?action=` directly (M-7).
  - Review Focus 4 is reworded (M-8).
  - `isSettingsMessageKey` is added (M-9).
  - `SchoolSettingsUpdate` no longer imports from `lib/` (M-10).
  - The `CASCADE` comment follows the controller ruling (M-11).
  - `pytest` is added to the imports, and §7d goes immediately before §8 (M-12).
  - The PR text records the two spec departures and the North school-week note (M-13).

The task graph didn't change. One item wasn't applied: M-12's optional idea to label the codes in audit values. It isn't in the spec, and it's left to the controller.

## Controller rulings / planner rulings

0. **`on_delete=CASCADE` stays (controller ruling, 2026-12-28).** A settings row is part of the school's identity. A school that has data is already protected from deletion by `PROTECT` on users, audit logs and the academic tables. The model carries a one-line comment saying so.

These rulings decide points where the spec is silent or doesn't match the code on `dev/admin` (`cdc2bb3`):

1. **No toast in Admin.** The spec says "a success toast after each save". The only toast in the repo is Finance's (`components/finance/ui/Toast.tsx`), and Admin may not import Finance's frontend. Instead, each card shows an inline `role="status"` success line under its Save button, the same pattern as `app/admin/finance/ApprovalsTab.tsx`.
2. **A stored `period` may be sent back unchanged.** While `PERIOD_ATTENDANCE_READY` is `False`, the API refuses `attendance_mode: "period"` **unless the row already holds `period`**. A dev database can hold `period` because Django admin isn't locked. Without this exception, the Rules card could never save there. This follows the academic slice's rule that an inactive teacher who is already assigned may be re-sent.
3. **The view doesn't use `SchoolScopedMixin`.** The spec's single-object view has no queryset and no id in its URL. `get_object()` returns `school_settings(request.user.school)`, and `IsSchoolAdmin` guarantees `school_id` isn't null. That keeps the view inside the user's school more strictly than a 404 would. Team guide §7's mixin rule is about list and detail views.
4. **A no-op PATCH writes nothing.** The service compares the request with the current values (the defaults when there's no row) **before** it creates anything. If nothing changed, it creates no row and writes no audit entry, and the response equals a GET. This keeps the spec's "a PATCH that changes nothing writes no entry" and still meets "the first PATCH creates the row" for any PATCH that changes something.
5. **First-save race.** The service locks the `School` row (`select_for_update`), then re-reads the settings and does the diff **under the lock**, then calls `get_or_create`. Two first saves run one after the other: one row, and the second diff sees the first save's values. This is the pattern of `set_current_year` in academic setup.
6. **E2E reset guard.** `seed_settings(demo, north, e2e)` first checks that `e2e.code == "e2e"`. If not, it raises `ValueError("seed_settings resets only the E2E Test School (code 'e2e').")` **before any write**. Only then does it reset that school to a blank profile and the defaults. `seed_demo` already refuses to run without `DEBUG`, and it already resets the E2E school's English name on every run (`_school("e2e", "E2E Test School")`).
7. **Settings types live in their own file.** They go in `frontend/types/school-settings.ts`, like `types/finance-oversight.ts`. The shared `types/api.ts` gets only the one `name_my` line, which keeps wave-1 merges small.
8. **Native radios inside a `<fieldset>`.** `components/ui` has no radio group. The radio groups are controlled through RHF's `Controller`, so a checked option that is disabled ("Per period" while locked) still submits its value.
9. **Text in shared docs.** The `me` change is documented in team guide **§7d**, not in §7's "Shared contract" bullet (shared-file rule). `README.md` isn't edited: all three wave-1 slices would edit the same status line, so the controller updates it at the wave merge.
10. **Spectacular.** The repo checks the schema with `spectacular --fail-on-warn`, through `tests/test_models.py`. The `--validate` flag needs `openapi_spec_validator`, which isn't installed, so it isn't used.

## Dependency graph

```
Task 1  backend: model, migration, helpers, Django admin, demo seed      Task 3  frontend foundation: types, schema, service, all strings,
   │                                                                        │     nav built, audit labels, Me.name_my, dashboard header
   ▼                                                                        ▼
Task 2  backend: API, audit action, me.name_my, team guide §7d           Task 4  /admin/settings page: profile and rules cards
   └──────────────────────────────┬──────────────────────────────────────────┘
                                  ▼
                    Task 5  integration: e2e, full checks, PR text
```

Tasks 1 and 3 start together. Task 2 starts from the merged Task 1 commit, and Task 4 from the merged Task 3 commit. Task 5 starts after all four are merged. No two tracks share a file.

## HTTP contract (both tracks build against this)

`GET /api/admin/school-settings/` and `PATCH /api/admin/school-settings/`. Only school admins may use them: signed out gets **401**; faculty, finance, student, parent and super admin get **403**. PUT, POST and DELETE get **405**.

Response (GET and PATCH):

```json
{
  "code": "demo",
  "name": "Demo Private School",
  "name_my": "",
  "address_en": "",
  "address_my": "",
  "phone": "",
  "email": "",
  "attendance_mode": "day",
  "school_week": "mon_fri",
  "period_attendance_ready": false,
  "updated_at": null
}
```

- Writable (PATCH is partial; send any subset): `name` (required when sent, 1–200 characters), `name_my` (≤ 200), `address_en` and `address_my` (≤ 250), `phone` (≤ 40), `email` (a valid email or `""`, ≤ 254), `attendance_mode` (`day` | `period`), `school_week` (`mon_fri` | `mon_sat`). Text is trimmed. `email` is stored in lower case.
- Read-only: `code`, `period_attendance_ready`, and `updated_at` (an ISO datetime, or `null` until the first save). Unknown keys, including `code` and `is_active`, are ignored.
- Errors use DRF's field shape `400 {"<field>": ["<message>"]}`. DRF's default messages apply: "This field may not be blank.", "Ensure this field has no more than N characters.", "Enter a valid email address.", `"\"x\" is not a valid choice."`. One message is our own:
  - `400 {"attendance_mode": ["Per-period attendance needs the timetable, which isn't built yet."]}` (the frontend key is `periodLocked`)
- Audit: action `school_settings.updated`, `target_type` `schoolsettings`, `target_id` = the school's id. `changes` holds only the changed fields as `[before, after]`; it can include `name`.

`GET /api/auth/me/` (and the `POST /api/auth/login/` response) now return `"school": {"id": 1, "name": "…", "name_my": ""}`. `name_my` is `""` when it isn't set. Super admin still gets `"school": null`.

## Global Constraints

The project rules in `docs/team-guide.md` (all of it) and `docs/i18n.md` bind every task.

**Scope (from the spec)**
- One campus per school. No logos or uploads, no Finance settings, no academic-year settings, no user preferences, no holidays, no timezone setting (it stays `Asia/Yangon`), no school name on the login page.
- **Don't edit Finance code** (`apps/finance/**`, `app/finance/**`, `components/finance/**`, `lib/finance/**`). `Letterhead` stays as it is.
- Don't edit `ProfileMenu`. It's an open question for the owner (spec, "Open for the team").
- Don't edit another portal's or another slice's files (`app/faculty/**`, `app/parents/**`, Guardians, Faculty Management).

**Git and parallel work**
- The slice branch is `dev/admin-settings`, from `dev/admin` after the controller commits this plan.
- Each task runs in its **own worktree** on its own task branch:
  - Task 1 `admin/settings-model`, from `dev/admin-settings`
  - Task 2 `admin/settings-api`, from the merged Task 1 commit
  - Task 3 `admin/settings-foundation`, from `dev/admin-settings`
  - Task 4 `admin/settings-page`, from the merged Task 3 commit
  - Task 5 `admin/settings-e2e`, from `dev/admin-settings` after all four merges
- The controller merges each reviewed task with `git merge --no-ff`.
- A task edits only the files in its own **Files** block.
- `messages/*.json` and `docs/i18n.md` belong to Task 3. If Task 4 finds a string missing, it adds the string in both files under `admin.schoolSettings.*` only, and says so in its report.
- **Wave-1 shared files** take one-line, append-only hooks:
  - `config/urls.py` (one import, `from apps.schools.api import SchoolSettingsView`, between `apps.audit.api` and `apps.students.api`, and one path; expect a conflict on adjacent import lines)
  - `seed_demo.py` (one import and one call)
  - `AuditAction`: one block **appended at the end** under `# School settings (admin slice 7).`. `lib/audit-format.ts` gets the same: one action at the end of `AUDIT_ACTIONS` and four fields at the end of `AUDIT_FIELDS`.
  - `SchoolSummarySerializer` (one field) and `SchoolSummary` in `types/api.ts` (one field)
  - in the messages files, the `audit.actions.school_settings` and `audit.fields.*` labels
  - nav: `settings` only. In `foundation.spec.ts`, **9 → 8** for this slice's own change. The controller fixes the combined count at the wave merge.
- **Worktree setup:**
  - Run `npm ci` in `frontend/` once.
  - Copy the repo-root `.env` into the worktree root. It's gitignored: never commit it.
  - Run `npx next typegen` before the first `tsc`.
  - The backend uses the shared venv `C:/Users/asus/project_zeequat/backend/.venv` with `POSTGRES_DB=zeeqwat_settings`, so its tests use `test_zeeqwat_settings`.
  - Never start a background process with a bare `&`.
- Commit messages are `admin: <what changed>`, a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. List every `git add` path; never `git add -A` or a whole folder.

**Backend**
- Use `record_audit` from `apps/audit/services.py`, with `diff_fields` (same module) for `changes` and `get_client_ip(request)` from `apps/audit/request.py` for `ip`, the way `apps/academics/api.py` imports it. The seed writes no audit entries.
- `PERIOD_ATTENDANCE_READY` is read at call time as `models.PERIOD_ATTENDANCE_READY` (a module reference), never through `from .models import PERIOD_ATTENDANCE_READY`. Otherwise tests can't monkeypatch it.
- Annotate every `SerializerMethodField` with `extend_schema_field`, so `spectacular --fail-on-warn` keeps passing.
- Code never uses `.save()` on the row that `school_settings()` returns. Only the service writes.

**Frontend**
- Colours only from `styles/theme.css` variables. Buttons are 40 px. Cards use `rounded-(--card-radius)` with 24 px padding. Body text is 14 px.
- All visible text goes in `messages/en.json` **and** `messages/my.json`, in Myanmar Unicode, in the `-ပါသည်` / `-ပါ` register. New terms go in the `docs/i18n.md` glossary and on its "Please check" list.
- 390 px: one column, radios stack, no page-level horizontal scroll.
- Reuse `FormInput`, `Loading`, `EmptyState`, `localName` (`lib/academic-helpers.ts`), `apiErrorToFieldErrors` (`lib/user-form.ts`) and `ME_QUERY_KEY` (`services/auth.ts`). Use `apiFetch` for every call, and `ensureCsrf()` first when there's no `csrftoken` cookie (as `services/academics.ts` does).
- Display rule: show the Burmese value when the UI language is `my` and the value isn't blank; otherwise show the English one.

**Checks**
- Backend, per task, from `backend/` with `POSTGRES_DB=zeeqwat_settings`:
  - `.venv/Scripts/python -m pytest -q -W error`
  - `.venv/Scripts/python manage.py check`
  - `.venv/Scripts/python manage.py makemigrations --check --dry-run`
  - `.venv/Scripts/python manage.py spectacular --fail-on-warn --file NUL` (`tests/test_models.py` runs it too)
- Frontend, per task, from `frontend/`: `npm test && npx tsc --noEmit && npm run lint`. Tasks 3 and 5 also run `npm run build`.
- Known flake: `app/admin/users/CreateUserModal.test.tsx` can time out under CPU load. Rerun it alone before concluding anything.

**Servers and e2e (Task 5 only)**
- Ports 3000 and 8000 belong to another project. Never use or stop them.
- ZeeQwat e2e runs on **3100/8100** against a fresh database (`migrate`, then `seed_finance`, which runs `seed_demo` first).
- The e2e tests are lockout-safe (successful sign-ins only), independent of test order, and safe to rerun on the same database (values carry `RUN`).
- Stop only the servers Task 5 started, by PID.

## Review Focus

1. **A school with no settings row.** This covers every existing school until its first save, and a school the super admin adds later. A teammate's helper call, `me` and the GET must return the defaults, write nothing and never crash. Tests: Task 1 `test_school_settings_defaults_without_a_row_and_writes_nothing`; Task 2 `test_get_without_a_row_returns_defaults` and `test_me_includes_the_burmese_school_name`.
2. **`period` was set in Django admin, and the admin then saves the Rules card.** The stored value goes back unchanged and the save works (ruling 2). Tests: Task 2 `test_a_stored_period_value_can_be_sent_back_unchanged`; Task 4 `keeps a stored Per period choice when saving the rules`.
3. **A PATCH that changes only letter case or spaces** (`" Office@Demo.TEST "` when `office@demo.test` is stored). It is a no-op: no audit entry and no row. Test: Task 2 `test_noop_patch_writes_no_audit_and_no_row`.
4. **Two first saves at once** (double click, two tabs). The result should be one row and no 500. This is covered by design: the service takes the lock, then compares values, then calls `get_or_create` (ruling 5). Test: Task 2 `test_save_locks_the_school_row` pins that the lock (`FOR UPDATE` on `schools_school`) is taken. A threaded concurrency test isn't worth the flakiness.
5. **The Burmese UI gets a server error.** The one message we know (`periodLocked`) shows in Burmese, and other DRF messages show as sent. A seed run must never reset a real school. Tests: Task 3 `settingsFormErrors` asserts; Task 4 `shows server field errors on the right field, in the UI language`; Task 1 `test_seed_settings_refuses_a_school_that_is_not_the_e2e_school`.

## File Structure

```
backend/apps/schools/models.py                 + SchoolSettings, AttendanceMode, SchoolWeek, PERIOD_ATTENDANCE_READY (T1)
backend/apps/schools/migrations/0002_schoolsettings.py   generated (T1)
backend/apps/schools/selectors.py              school_settings, school_days, school_profile (T1)
backend/apps/schools/admin.py                  + SchoolSettingsAdmin (T1)
backend/apps/accounts/management/commands/_demo_settings.py   seed_settings (T1)
backend/apps/schools/services.py               update_school_settings (T2)
backend/apps/schools/serializers.py            SchoolSettingsSerializer (T2)
backend/apps/schools/api.py                    SchoolSettingsView (T2)
backend/tests/test_school_settings.py          helpers + seed (T1), API + audit + me (T2)
frontend/types/school-settings.ts              (T3)
frontend/lib/school-settings-form.ts           Zod schemas, field lists, error mapping (T3)
frontend/services/school-settings.ts           query + mutation hooks (T3)
frontend/app/admin/settings/page.tsx           header, load states, two cards (T4)
frontend/app/admin/settings/ProfileCard.tsx    (T4)
frontend/app/admin/settings/RulesCard.tsx      (T4)
frontend/e2e/school-settings.spec.ts           (T5)
```

---

### Task 1: Backend model, helpers, Django admin and demo seed

**Files:**
- Modify: `backend/apps/schools/models.py`, `backend/apps/schools/admin.py`, `backend/apps/accounts/management/commands/seed_demo.py` (one import, one call)
- Create: `backend/apps/schools/selectors.py`, `backend/apps/schools/migrations/0002_schoolsettings.py` (generated), `backend/apps/accounts/management/commands/_demo_settings.py`
- Test: `backend/tests/test_school_settings.py`

**Interfaces:**
- Consumes: `School`; the `school`, `other_school` fixtures (`tests/conftest.py`); `seed_demo`'s `demo`, `north`, `e2e` schools.
- Produces, in `apps/schools/models.py`:
  - `PERIOD_ATTENDANCE_READY = False`, with a comment: the Timetable slice flips it to `True`.
  - `class AttendanceMode(models.TextChoices)`: `DAY = "day", "Once a day"`; `PERIOD = "period", "Per period"`.
  - `class SchoolWeek(models.TextChoices)`: `MON_FRI = "mon_fri", "Monday to Friday"`; `MON_SAT = "mon_sat", "Monday to Saturday"`.
  - `SchoolSettings` has these fields:
    - `school = OneToOneField(School, on_delete=CASCADE, primary_key=True, related_name="+")`, with the comment `# CASCADE: this row is part of the school's identity; schools with data are already PROTECTed by users and audit logs.`
    - `name_my = CharField(max_length=200, blank=True)`
    - `address_en`, `address_my = CharField(max_length=250, blank=True)`
    - `phone = CharField(max_length=40, blank=True)`
    - `email = EmailField(blank=True)`
    - `attendance_mode = CharField(max_length=10, choices=AttendanceMode.choices, default="day")`
    - `school_week = CharField(max_length=10, choices=SchoolWeek.choices, default="mon_fri")`
    - `updated_at = DateTimeField(auto_now=True)`
  - It also has `verbose_name = verbose_name_plural = "school settings"` and `__str__` returning the school's name. Its docstring says: read it only through `apps.schools.selectors`.
  - `save()` sets `self.email = self.email.strip().lower()` before `super().save(...)`. That way Django admin also stores email in lower case, as the spec requires.
- Produces, in `apps/schools/selectors.py`:
  - `SCHOOL_WEEK_DAYS: dict[str, tuple[int, ...]] = {"mon_fri": (0, 1, 2, 3, 4), "mon_sat": (0, 1, 2, 3, 4, 5)}`
  - `school_settings(school: School) -> SchoolSettings`: the saved row, else `SchoolSettings(school=school)` (unsaved; one query, no write)
  - `school_days(school: School) -> tuple[int, ...]`: `date.weekday()` numbers, Monday = 0
  - `school_profile(school: School) -> dict`: `{"name": {"en", "my"}, "address": {"en", "my"}, "phone", "email"}`. `my` falls back to `en` when blank. The shape is Finance's `letterhead(school)` plus `email`.
- Produces `SchoolSettingsAdmin`, registered for `SchoolSettings` with `list_display = ("school", "attendance_mode", "school_week")`. There's no inline on `SchoolAdmin`.
- Produces, in `_demo_settings.py`, `seed_settings(demo: School, north: School, e2e: School) -> None`. It applies the E2E guard first (ruling 6). Then, inside one `transaction.atomic()`, it calls `update_or_create(school=…, defaults=…)` for each school. Every Burmese value is marked `# Burmese: native review pending`. It writes no audit entries.

  | School | name_my | address_en / address_my | phone | email | mode | week |
  |---|---|---|---|---|---|---|
  | demo | `ဇီးကွက် နမူနာကျောင်း` | `Sample Street, Yangon` / `နမူနာလမ်း၊ ရန်ကုန်` | `09 000 000 000` | `office@demo.zeeqwat.test` | `day` | `mon_fri` |
  | north | `မြောက်ပိုင်း နမူနာကျောင်း` | `North Road, Mandalay` / `မြောက်ပိုင်းလမ်း၊ မန္တလေး` | `09 000 000 001` | `office@north.zeeqwat.test` | `day` | `mon_sat` |
  | e2e | `""` | `""` / `""` | `""` | `""` | `day` | `mon_fri` |

  The demo row matches Finance's `Letterhead` seed (`seed_finance.py`). `seed_demo.py` gets `from ._demo_settings import seed_settings` and one line, `seed_settings(demo, north, e2e)`, right after the accounts `with transaction.atomic():` block and before the academics `try`.

- [ ] **Step 1: Write the failing tests** in `tests/test_school_settings.py`. Imports: `pytest`, `School`, `SchoolSettings`, `PERIOD_ATTENDANCE_READY`, the three selectors, `seed_settings`, `call_command`, `django.contrib.admin`, `IntegrityError`.

```python
def test_school_settings_defaults_without_a_row_and_writes_nothing(school, django_assert_num_queries):
    with django_assert_num_queries(1):
        s = school_settings(school)
    assert s._state.adding and s.pk == school.pk
    assert (s.name_my, s.address_en, s.address_my, s.phone, s.email, s.attendance_mode, s.school_week, s.updated_at) == (
        "", "", "", "", "", "day", "mon_fri", None)
    assert SchoolSettings.objects.count() == 0

def test_school_settings_returns_the_saved_row(school):
    SchoolSettings.objects.create(school=school, name_my="ဒီမို ကျောင်း", school_week="mon_sat")
    s = school_settings(school)
    assert not s._state.adding and (s.name_my, s.school_week) == ("ဒီမို ကျောင်း", "mon_sat") and s.updated_at is not None

def test_school_days_for_both_weeks(school, other_school):
    SchoolSettings.objects.create(school=other_school, school_week="mon_sat")
    assert school_days(school) == (0, 1, 2, 3, 4)
    assert school_days(other_school) == (0, 1, 2, 3, 4, 5)

def test_school_profile_falls_back_to_english(school):
    assert school_profile(school) == {"name": {"en": "Demo School", "my": "Demo School"},
                                      "address": {"en": "", "my": ""}, "phone": "", "email": ""}
    SchoolSettings.objects.create(school=school, name_my="ဒီမို ကျောင်း", address_en="1 Main Road", phone="09 1", email="office@demo.test")
    assert school_profile(school) == {"name": {"en": "Demo School", "my": "ဒီမို ကျောင်း"},
                                      "address": {"en": "1 Main Road", "my": "1 Main Road"}, "phone": "09 1", "email": "office@demo.test"}

def test_helpers_keep_schools_apart(school, other_school):
    SchoolSettings.objects.create(school=other_school, name_my="အခြား", attendance_mode="period", school_week="mon_sat")
    assert (school_settings(school).name_my, school_settings(school).attendance_mode, school_days(school)) == ("", "day", (0, 1, 2, 3, 4))

def test_one_settings_row_per_school_and_no_reverse_accessor(school):
    SchoolSettings.objects.create(school=school)
    with pytest.raises(IntegrityError):
        SchoolSettings.objects.create(school=school)
    assert not hasattr(School, "schoolsettings") and not hasattr(School, "settings")   # related_name="+"

def test_email_is_stored_in_lower_case_on_every_save(school):
    SchoolSettings.objects.create(school=school, email=" Office@Demo.TEST ")    # Django admin writes through save() too
    assert SchoolSettings.objects.get().email == "office@demo.test"

def test_period_attendance_is_locked_and_admin_is_registered():
    assert PERIOD_ATTENDANCE_READY is False
    assert admin.site.is_registered(SchoolSettings)

def test_seed_sets_the_demo_schools_and_is_idempotent(db, settings):
    settings.DEBUG = True
    call_command("seed_demo"); call_command("seed_demo")
    demo, north, e2e = (School.objects.get(code=c) for c in ("demo", "north", "e2e"))
    assert SchoolSettings.objects.count() == 3
    assert school_profile(demo) == {"name": {"en": "Demo Private School", "my": "ဇီးကွက် နမူနာကျောင်း"},
                                    "address": {"en": "Sample Street, Yangon", "my": "နမူနာလမ်း၊ ရန်ကုန်"},
                                    "phone": "09 000 000 000", "email": "office@demo.zeeqwat.test"}
    assert school_profile(north)["email"] == "office@north.zeeqwat.test" and school_profile(north)["name"]["my"] != "North Demo School"
    assert (school_days(demo), school_days(north), school_days(e2e)) == ((0, 1, 2, 3, 4), (0, 1, 2, 3, 4, 5), (0, 1, 2, 3, 4))
    assert {school_settings(s).attendance_mode for s in (demo, north, e2e)} == {"day"}

def test_seed_resets_the_e2e_school(db, settings):
    settings.DEBUG = True
    call_command("seed_demo")
    e2e = School.objects.get(code="e2e")
    SchoolSettings.objects.filter(school=e2e).update(name_my="x", address_en="y", phone="1", email="a@b.test", attendance_mode="period", school_week="mon_sat")
    School.objects.filter(pk=e2e.pk).update(name="Renamed by a test")
    call_command("seed_demo")
    e2e.refresh_from_db(); s = school_settings(e2e)
    assert e2e.name == "E2E Test School"
    assert (s.name_my, s.address_en, s.address_my, s.phone, s.email, s.attendance_mode, s.school_week) == ("", "", "", "", "", "day", "mon_fri")

def test_seed_settings_refuses_a_school_that_is_not_the_e2e_school(db):
    demo, north = School.objects.create(name="D", code="demo"), School.objects.create(name="N", code="north")
    real = School.objects.create(name="Real School", code="real")
    SchoolSettings.objects.create(school=real, phone="09 555")
    with pytest.raises(ValueError, match="E2E Test School"):
        seed_settings(demo, north, real)
    assert school_settings(real).phone == "09 555"
    assert not SchoolSettings.objects.filter(school__in=[demo, north]).exists()   # refused before any write
```

- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_settings .venv/Scripts/python -m pytest tests/test_school_settings.py -q -W error`. Expected: ImportError (`SchoolSettings` doesn't exist).
- [ ] **Step 3: Implement the model, run `makemigrations schools`** (expected name `0002_schoolsettings`: table only, no data step), the selectors, the admin and `_demo_settings.py`, then add the import and call to `seed_demo.py`.
- [ ] **Step 4: Run the tests to verify they pass.** Same command. Expected: PASS.
- [ ] **Step 5: Run every backend check** (Global Constraints). Expected: all pass; `makemigrations --check` reports no changes.
- [ ] **Step 6: Commit.**

```bash
git add backend/apps/schools/models.py backend/apps/schools/admin.py backend/apps/schools/selectors.py \
  backend/apps/schools/migrations/0002_schoolsettings.py \
  backend/apps/accounts/management/commands/_demo_settings.py backend/apps/accounts/management/commands/seed_demo.py \
  backend/tests/test_school_settings.py
git commit -m "admin: school settings model, read helpers and demo seed" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Settings API, audit action, `me.school.name_my`, team guide §7d

**Files:**
- Create: `backend/apps/schools/services.py`, `backend/apps/schools/serializers.py`, `backend/apps/schools/api.py`
- Modify:
  - `backend/apps/audit/models.py` (an appended block)
  - `backend/config/urls.py` (one import and one path; see Global Constraints)
  - `backend/apps/accounts/serializers.py` (`SchoolSummarySerializer`)
  - `docs/team-guide.md`: a new §7d **immediately before `## 8. Tests`**. Guardians and Faculty Management add §7b and §7c after §7a, so the merge order comes out §7b, §7c, §7d.
- Test: `backend/tests/test_school_settings.py` (append), `backend/tests/test_auth_api.py`

**Interfaces:**
- Consumes: Task 1's `SchoolSettings`, `school_settings`, the `models.PERIOD_ATTENDANCE_READY` module attribute; `IsSchoolAdmin` (`apps/accounts/permissions.py`), `record_audit` and `diff_fields` (`apps/audit/services.py`), `get_client_ip` (`apps/audit/request.py`).
- Produces:
  - `AuditAction.SCHOOL_SETTINGS_UPDATED = "school_settings.updated", "School settings updated"`, appended at the end under `# School settings (admin slice 7).`
  - `EDITABLE_FIELDS = ("name", "name_my", "address_en", "address_my", "phone", "email", "attendance_mode", "school_week")` in `services.py`
  - `update_school_settings(*, school: School, actor: User, ip: str | None, data: dict) -> SchoolSettings` in `services.py`. `data` is flat and holds any subset of `EDITABLE_FIELDS`, already validated. It follows rulings 4 and 5: one `transaction.atomic()`, `School.objects.select_for_update().get(pk=school.pk)`, a diff under the lock (with `name` compared against `School.name`), and then, only if something changed, the writes: `get_or_create`; `School.name` saved with `update_fields=["name"]` when `name` changed; the settings row saved **whenever anything changed, including only `name`**, so `updated_at` moves; and one `record_audit(action=SCHOOL_SETTINGS_UPDATED, target=<row>, changes=diff)`. It returns the current row, saved or default.
  - `SchoolSettingsSerializer` in `serializers.py`. It reads a `SchoolSettings` (saved or unsaved) and produces exactly the contract's response keys. Its rules:
    - `name = serializers.CharField(max_length=200, source="school.name")`. `code` (from `school.code`) and `updated_at` are read-only.
    - DRF nests a dotted source in `validated_data` (`{"school": {"name": …}}`). The view flattens it before calling the service: `data = {**{k: v for k, v in vd.items() if k != "school"}, **({"name": vd["school"]["name"]} if "school" in vd else {})}`.
    - `period_attendance_ready` is a `SerializerMethodField` annotated `@extend_schema_field(OpenApiTypes.BOOL)`.
    - `validate_email` returns the value in lower case.
    - `validate_attendance_mode` refuses `"period"` with the exact contract message when `not models.PERIOD_ATTENDANCE_READY` and `self.instance.attendance_mode != "period"` (ruling 2).
    - It has no `create`. Saving is the service's job.
  - `SchoolSettingsView(generics.RetrieveUpdateAPIView)` in `api.py`:
    - `permission_classes = [IsSchoolAdmin]`, `http_method_names = ["get", "patch", "head", "options"]`, `serializer_class = SchoolSettingsSerializer`
    - `get_object()` returns `school_settings(self.request.user.school)` (ruling 3)
    - The PATCH validates with `partial=True`, calls `update_school_settings(..., ip=get_client_ip(request))`, and answers with the serializer of the returned row (the same shape as GET)
    - If spectacular warns about a missing queryset, add `queryset = SchoolSettings.objects.none()`. It is never used.
  - `config/urls.py`: `from apps.schools.api import SchoolSettingsView` (between the `apps.audit.api` and `apps.students.api` imports) and `path("api/admin/school-settings/", SchoolSettingsView.as_view(), name="admin-school-settings")`, next to the other `api/admin/…` paths and before the router include.
  - `SchoolSummarySerializer.fields = ["id", "name", "name_my"]`. `name_my` is a `SerializerMethodField` → `school_settings(obj).name_my`, with `@extend_schema_field(OpenApiTypes.STR)`.
  - Team guide **§7d "School settings: use the helpers"**. It covers:
    - the three helpers (a table, as in §7a) and the spec's code example
    - "read settings only through these helpers; never `SchoolSettings.objects` and never `.save()` the returned row"
    - "ask the Admin owner for a new switch rather than adding a table of your own"
    - `school_days` excludes holidays (Events, later)
    - a change to the school week applies from now
    - `attendance_mode` is `day` until Timetable sets `PERIOD_ATTENDANCE_READY = True`
    - `me.school.name_my` and the display rule
    - for Finance: `school_profile` has the shape of `letterhead(school)` plus `email`

- [ ] **Step 1: Update the two exact `me` assertions in `tests/test_auth_api.py`** (they fail after this task's change): `test_login_success_returns_me_and_records_event` (line 28) and `test_me_returns_signed_in_user` (line 130) both expect `"school": {"id": school.id, "name": "Demo School", "name_my": ""}`.
- [ ] **Step 2: Append the failing API tests** to `tests/test_school_settings.py`. Use `URL = "/api/admin/school-settings/"`; `AuditLog`, `Role`, `APIClient`, `CaptureQueriesContext` and `connection` are imported.

```python
DEFAULTS = {"code": "demo", "name": "Demo School", "name_my": "", "address_en": "", "address_my": "", "phone": "", "email": "",
            "attendance_mode": "day", "school_week": "mon_fri", "period_attendance_ready": False, "updated_at": None}
LOCKED = "Per-period attendance needs the timetable, which isn't built yet."

def test_signed_out_gets_401(api_client):
    assert api_client.get(URL).status_code == 401 and api_client.patch(URL, {}, format="json").status_code == 401

@pytest.mark.parametrize("role", [Role.FACULTY, Role.FINANCE, Role.STUDENT, Role.PARENT, Role.SUPER_ADMIN])
def test_other_roles_get_403(api_client, make_user, role):
    extra = {"school": None} if role == Role.SUPER_ADMIN else {}
    api_client.force_login(make_user("x@demo.test", role=role, **extra))
    assert api_client.get(URL).status_code == 403 and api_client.patch(URL, {"phone": "1"}, format="json").status_code == 403

def test_put_and_delete_are_not_allowed(admin_client):
    assert admin_client.put(URL, DEFAULTS, format="json").status_code == 405 and admin_client.delete(URL).status_code == 405

def test_get_without_a_row_returns_defaults(admin_client):
    r = admin_client.get(URL)
    assert r.status_code == 200 and r.data == DEFAULTS and SchoolSettings.objects.count() == 0

def test_first_patch_creates_the_row_and_saves_the_name(admin_client, school):
    r = admin_client.patch(URL, {"name": "  Demo High School ", "name_my": "ဒီမို အထက်တန်းကျောင်း",
                                 "phone": " 09 123 456 789 ", "email": "Office@Demo.TEST"}, format="json")
    assert r.status_code == 200
    assert (r.data["name"], r.data["phone"], r.data["email"]) == ("Demo High School", "09 123 456 789", "office@demo.test")
    assert r.data["updated_at"] is not None
    school.refresh_from_db()
    assert school.name == "Demo High School" and SchoolSettings.objects.get().pk == school.pk
    before = SchoolSettings.objects.get().updated_at
    admin_client.patch(URL, {"name": "Demo School 2"}, format="json")      # only the name changes: the row is saved too
    assert SchoolSettings.objects.get().updated_at > before
    admin_client.patch(URL, {"school_week": "mon_sat"}, format="json")
    assert SchoolSettings.objects.count() == 1 and school_settings(school).name_my == "ဒီမို အထက်တန်းကျောင်း"   # partial

@pytest.mark.parametrize("body", [{"name": ""}, {"name": "   "}, {"name": "x" * 201}, {"phone": None}, {"email": "not-an-email"}, {"attendance_mode": "weekly"},
                                  {"school_week": "sun_thu"}, {"phone": "1" * 41}, {"address_en": "a" * 251}, {"name_my": "မ" * 201}])
def test_invalid_values_are_refused(admin_client, school, body):
    r = admin_client.patch(URL, body, format="json")
    assert r.status_code == 400 and list(r.data) == list(body)
    school.refresh_from_db()
    assert school.name == "Demo School" and SchoolSettings.objects.count() == 0

def test_period_is_refused_while_locked(admin_client):
    r = admin_client.patch(URL, {"attendance_mode": "period"}, format="json")
    assert r.status_code == 400 and r.data == {"attendance_mode": [LOCKED]}

def test_period_is_accepted_when_the_timetable_is_ready(admin_client, monkeypatch):
    monkeypatch.setattr("apps.schools.models.PERIOD_ATTENDANCE_READY", True)
    r = admin_client.patch(URL, {"attendance_mode": "period"}, format="json")
    assert r.status_code == 200 and r.data["attendance_mode"] == "period" and r.data["period_attendance_ready"] is True

def test_a_stored_period_value_can_be_sent_back_unchanged(admin_client, school):
    SchoolSettings.objects.create(school=school, attendance_mode="period")       # set in Django admin on a dev database
    r = admin_client.patch(URL, {"attendance_mode": "period", "school_week": "mon_sat"}, format="json")
    assert r.status_code == 200 and (r.data["attendance_mode"], r.data["school_week"]) == ("period", "mon_sat")

def test_code_and_is_active_cannot_be_changed(admin_client, school):
    r = admin_client.patch(URL, {"code": "hacked", "is_active": False, "name_my": "ဒီမို"}, format="json")
    school.refresh_from_db()
    assert r.status_code == 200 and r.data["code"] == "demo" and (school.code, school.is_active) == ("demo", True)

def test_each_school_sees_and_edits_only_its_own(admin_client, make_user, school, other_school):
    SchoolSettings.objects.create(school=other_school, phone="09 9")
    admin_client.patch(URL, {"name": "Changed", "phone": "09 1"}, format="json")
    other_school.refresh_from_db()
    assert (other_school.name, school_settings(other_school).phone) == ("Other School", "09 9")
    other = APIClient(); other.force_login(make_user("admin@other.test", role=Role.SCHOOL_ADMIN, school=other_school))
    assert {k: other.get(URL).data[k] for k in ("code", "name", "phone")} == {"code": "other", "name": "Other School", "phone": "09 9"}

def test_patch_audits_only_the_changed_fields(admin_client, school, school_admin):
    SchoolSettings.objects.create(school=school, phone="09 1")
    admin_client.patch(URL, {"name": "Demo High School", "phone": "09 1", "school_week": "mon_sat"}, format="json")
    log = AuditLog.objects.get()
    assert (log.action, log.target_type, log.target_id, log.actor, log.school) == (
        "school_settings.updated", "schoolsettings", str(school.pk), school_admin, school)
    assert log.changes == {"name": ["Demo School", "Demo High School"], "school_week": ["mon_fri", "mon_sat"]}

def test_noop_patch_writes_no_audit_and_no_row(admin_client, school):
    assert admin_client.patch(URL, {"name": " Demo School ", "attendance_mode": "day", "email": ""}, format="json").status_code == 200
    assert (AuditLog.objects.count(), SchoolSettings.objects.count()) == (0, 0)
    SchoolSettings.objects.create(school=school, email="office@demo.test")
    assert admin_client.patch(URL, {"email": " Office@Demo.TEST "}, format="json").data["email"] == "office@demo.test"
    assert AuditLog.objects.count() == 0

def test_save_locks_the_school_row(admin_client):
    with CaptureQueriesContext(connection) as ctx:
        admin_client.patch(URL, {"phone": "09 1"}, format="json")
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)

def test_me_includes_the_burmese_school_name(admin_client, school):
    assert admin_client.get("/api/auth/me/").data["school"] == {"id": school.id, "name": "Demo School", "name_my": ""}
    SchoolSettings.objects.create(school=school, name_my="ဒီမို ကျောင်း")
    assert admin_client.get("/api/auth/me/").data["school"]["name_my"] == "ဒီမို ကျောင်း"
```

- [ ] **Step 3: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_settings .venv/Scripts/python -m pytest tests/test_school_settings.py tests/test_auth_api.py -q -W error`. Expected: the new API tests get 404 and the `me` tests fail.
- [ ] **Step 4: Implement** the audit action, `services.py`, `serializers.py`, `api.py`, the URL and the `SchoolSummarySerializer` field.
- [ ] **Step 5: Run them to verify they pass.** Same command. Expected: PASS.
- [ ] **Step 6: Write team guide §7d** as described under Interfaces.
- [ ] **Step 7: Run every backend check.** Expected: all pass, including `tests/test_models.py` (spectacular `--fail-on-warn`).
- [ ] **Step 8: Commit.**

```bash
git add backend/apps/schools/services.py backend/apps/schools/serializers.py backend/apps/schools/api.py \
  backend/apps/audit/models.py backend/config/urls.py backend/apps/accounts/serializers.py \
  backend/tests/test_school_settings.py backend/tests/test_auth_api.py docs/team-guide.md
git commit -m "admin: school settings API, audit entry and Burmese school name in me" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Frontend foundation: types, schema, service, all strings, nav, audit labels, `Me`

**Files:**
- Create: `frontend/types/school-settings.ts`, `frontend/lib/school-settings-form.ts`, `frontend/services/school-settings.ts`
- Modify: `frontend/types/api.ts` (`SchoolSummary.name_my`), `frontend/messages/en.json`, `frontend/messages/my.json`, `frontend/lib/audit-format.ts`, `frontend/lib/admin-nav.ts`, `frontend/e2e/foundation.spec.ts` (the "The 9 unbuilt sections" comment, `toHaveCount(9)` and the loop bound `i < 9` all become 8), `frontend/app/admin/page.tsx` (school name by the display rule), `docs/i18n.md`
- Test: `frontend/lib/school-settings-form.test.ts`, `frontend/lib/audit-format.test.ts`, `frontend/lib/admin-nav.test.ts`, `frontend/app/admin/page.test.tsx`, `frontend/app/admin/users/[id]/page.test.tsx` (fixture only)

**Interfaces:**
- Consumes: the HTTP contract; `apiFetch`, `ApiError`, `ensureCsrf`, `getCookie`; `ME_QUERY_KEY`; `apiErrorToFieldErrors`; `localName`.
- Produces:
  - `types/api.ts`: `SchoolSummary { id: number; name: string; /** "" when not set. */ name_my: string }`
  - `types/school-settings.ts`:
    - `AttendanceMode = "day" | "period"`; `SchoolWeek = "mon_fri" | "mon_sat"`
    - `SchoolSettings { code: string; name: string; name_my: string; address_en: string; address_my: string; phone: string; email: string; attendance_mode: AttendanceMode; school_week: SchoolWeek; period_attendance_ready: boolean; updated_at: string | null }`
    - `SchoolSettingsUpdate = Partial<Omit<SchoolSettings, "code" | "period_attendance_ready" | "updated_at">>` (no import from `lib/`)
  - `lib/school-settings-form.ts`. Messages are keys under `admin.schoolSettings.errors`:
    - `PROFILE_FIELDS = ["name", "name_my", "address_en", "address_my", "phone", "email"] as const`; `RULES_FIELDS = ["attendance_mode", "school_week"] as const`; `type SettingsField = (typeof PROFILE_FIELDS)[number] | (typeof RULES_FIELDS)[number]`
    - `profileSchema`: `name` trimmed 1–200 (`"required"` / `"tooLong"`); `name_my` ≤ 200; `address_en`, `address_my` ≤ 250; `phone` ≤ 40; `email` trimmed, lower-cased, `""` or a valid email (`"invalidEmail"`), ≤ 254. Every field is trimmed.
    - `rulesSchema = z.object({ attendance_mode: z.enum(["day", "period"]), school_week: z.enum(["mon_fri", "mon_sat"]) })`
    - `SETTINGS_MESSAGE_KEYS = ["periodLocked"] as const`; `type SettingsMessageKey = (typeof SETTINGS_MESSAGE_KEYS)[number]`; `isSettingsMessageKey(value: string): value is SettingsMessageKey`
    - `settingsMessageKey(message: string): SettingsMessageKey | undefined`: the contract's exact `attendance_mode` message → `"periodLocked"` (own keys only, `Object.hasOwn`)
    - `settingsFormErrors(err: unknown, fields: readonly SettingsField[]): { fields: Partial<Record<SettingsField, string>>; form?: string }`. It is built on `apiErrorToFieldErrors`. A field in `fields` goes to `fields`. Any other key (another card's field, `detail`, an unknown key) goes to `form`, first one wins. Each message is replaced by `errors.<key>`'s **key** (`"periodLocked"`) when `settingsMessageKey` knows it. Otherwise the raw server text stays. A non-`ApiError` (or a body that isn't an object) gives `{ fields: {}, form: undefined }`; the card then shows `errors.saveFailed`.
  - `services/school-settings.ts`:
    - `SCHOOL_SETTINGS_KEY = ["school-settings"] as const`
    - `useSchoolSettings()` GETs `/api/admin/school-settings/` → `SchoolSettings`
    - `useSaveSchoolSettings()` is a mutation `(body: SchoolSettingsUpdate) => PATCH /api/admin/school-settings/` → `SchoolSettings`. It calls `ensureCsrf()` first when there's no `csrftoken` cookie. `onSuccess`: `setQueryData(SCHOOL_SETTINGS_KEY, data)` and `invalidateQueries({ queryKey: ME_QUERY_KEY })`.
  - `lib/admin-nav.ts`: `settings` → `built: true` (only this item)
  - `lib/audit-format.ts`: `"school_settings.updated"` appended at the end of `AUDIT_ACTIONS` under `// School settings (admin slice 7).`; `"address_en", "address_my", "attendance_mode", "school_week"` appended at the end of `AUDIT_FIELDS`
  - `app/admin/page.tsx`: the header line becomes `me?.school ? localName(me.school.name, me.school.name_my, locale) : null`, with `locale` from `useLocale()`
  - Strings (en + my), all of them now. Keys sit under `admin.schoolSettings.` unless they start with `audit.`. The page title reuses `nav.settings`; Retry reuses `common.retry`; "(optional)" reuses `common.optional`.

  | Key | English | Burmese |
  |---|---|---|
  | `subtitle` | Your school's details and the rules that apply to the whole school. | ကျောင်း၏ အချက်အလက်များနှင့် ကျောင်းတစ်ခုလုံးတွင် သက်ဆိုင်သော စည်းမျဉ်းများ။ |
  | `profile.title` | School profile | ကျောင်း အချက်အလက် |
  | `profile.hint` | Shown on printed documents such as receipts and report cards. | ပြေစာနှင့် အမှတ်စာရင်းကဲ့သို့ ပုံနှိပ်စာရွက်စာတမ်းများတွင် ပြပါသည်။ |
  | `profile.name` | School name (English) | ကျောင်းအမည် (အင်္ဂလိပ်) |
  | `profile.nameMy` | School name (Burmese) | ကျောင်းအမည် (မြန်မာ) |
  | `profile.addressEn` | Address (English) | လိပ်စာ (အင်္ဂလိပ်) |
  | `profile.addressMy` | Address (Burmese) | လိပ်စာ (မြန်မာ) |
  | `profile.phone` | Phone | ဖုန်းနံပါတ် |
  | `profile.email` | Email | အီးမေးလ် |
  | `profile.code` | School code | ကျောင်းကုဒ် |
  | `profile.codeHint` | Set by ZeeQwat. It can't be changed here. | ZeeQwat က သတ်မှတ်ထားပါသည်။ ဤနေရာတွင် ပြောင်း၍ မရပါ။ |
  | `profile.save` | Save profile | အချက်အလက် သိမ်းမည် |
  | `profile.saved` | School profile saved. | ကျောင်း အချက်အလက်ကို သိမ်းပြီးပါပြီ။ |
  | `rules.title` | School rules | ကျောင်း စည်းမျဉ်းများ |
  | `rules.attendanceMode` | Attendance is taken | ကျောင်းတက်ရောက်မှု မှတ်ပုံ |
  | `rules.day` | Once a day | တစ်နေ့ တစ်ကြိမ် |
  | `rules.period` | Per period | အချိန်ပိုင်းအလိုက် |
  | `rules.periodLocked` | Needs the timetable (coming soon) | အချိန်ဇယား လိုအပ်ပါသည် (မကြာမီ ရရှိပါမည်) |
  | `rules.schoolWeek` | School days | ကျောင်းဖွင့်ရက်များ |
  | `rules.monFri` | Monday to Friday | တနင်္လာမှ သောကြာ |
  | `rules.monSat` | Monday to Saturday | တနင်္လာမှ စနေ |
  | `rules.weekHint` | A change applies from today. Past attendance isn't changed. | ပြောင်းလဲမှုသည် ယနေ့မှစ၍ အသက်ဝင်ပါသည်။ ယခင် တက်ရောက်မှု မှတ်တမ်းများကို မပြောင်းပါ။ |
  | `rules.save` | Save rules | စည်းမျဉ်းများ သိမ်းမည် |
  | `rules.saved` | School rules saved. | ကျောင်း စည်းမျဉ်းများကို သိမ်းပြီးပါပြီ။ |
  | `saving` | Saving… | သိမ်းနေသည်… |
  | `errors.required` | Enter the school's name in English. | ကျောင်းအမည်ကို အင်္ဂလိပ်လို ထည့်ပါ။ |
  | `errors.tooLong` | This is too long. | စာလုံးရေ များလွန်းပါသည်။ |
  | `errors.invalidEmail` | Enter a valid email address. | မှန်ကန်သော အီးမေးလ်လိပ်စာကို ထည့်ပါ။ |
  | `errors.periodLocked` | Per-period attendance needs the timetable, which isn't built yet. | အချိန်ပိုင်းအလိုက် တက်ရောက်မှုအတွက် အချိန်ဇယား လိုအပ်ပြီး ၎င်းကို မတည်ဆောက်ရသေးပါ။ |
  | `errors.saveFailed` | We couldn't save. Try again. | သိမ်း၍ မရပါ။ ထပ်မံကြိုးစားပါ။ |
  | `forbidden.title` | You don't have access to school settings | ကျောင်း ဆက်တင်များကို ကြည့်ရှုခွင့် မရှိပါ |
  | `forbidden.description` | Only school admins can see this page. | ကျောင်းစီမံခန့်ခွဲသူများသာ ဤစာမျက်နှာကို ကြည့်ရှုနိုင်ပါသည်။ |
  | `loadError.title` | We couldn't load the school settings | ကျောင်း ဆက်တင်များကို ဖွင့်၍ မရပါ |
  | `loadError.description` | Check your connection and try again. | အင်တာနက် ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။ |
  | `audit.actions.school_settings.updated` | School settings updated | ကျောင်း ဆက်တင်များ ပြင်ဆင်မှု |
  | `audit.fields.address_en` | Address (English) | လိပ်စာ (အင်္ဂလိပ်) |
  | `audit.fields.address_my` | Address (Burmese) | လိပ်စာ (မြန်မာ) |
  | `audit.fields.attendance_mode` | Attendance mode | ကျောင်းတက်ရောက်မှု မှတ်ပုံ |
  | `audit.fields.school_week` | School days | ကျောင်းဖွင့်ရက်များ |

  - `docs/i18n.md` gets two additions:
    - A glossary group row `| **School settings** | |` with School profile ကျောင်း အချက်အလက်, School rules ကျောင်း စည်းမျဉ်းများ, Attendance mode ကျောင်းတက်ရောက်မှု မှတ်ပုံ, Once a day တစ်နေ့ တစ်ကြိမ်, Per period အချိန်ပိုင်းအလိုက်, School days ကျောင်းဖွင့်ရက်များ and School code ကျောင်းကုဒ်.
    - A "Please check" subsection `### School settings (admin slice 7)` at the end. It lists:
      - those terms
      - `rules.periodLocked`, `rules.weekHint` and `errors.periodLocked`
      - the seeded values in `_demo_settings.py`: `ဇီးကွက် နမူနာကျောင်း` and `နမူနာလမ်း၊ ရန်ကုန်` (Demo Private School; the same as Finance's letterhead seed), and `မြောက်ပိုင်း နမူနာကျောင်း` and `မြောက်ပိုင်းလမ်း၊ မန္တလေး` (North Demo School)

- [ ] **Step 1: Write the failing tests.**
  - `lib/school-settings-form.test.ts`:

```ts
const ok = { name: " Demo School ", name_my: "", address_en: "", address_my: "", phone: " 09 1 ", email: " Office@Demo.TEST " };
expect(profileSchema.parse(ok)).toEqual({ name: "Demo School", name_my: "", address_en: "", address_my: "", phone: "09 1", email: "office@demo.test" });
expect(profileSchema.safeParse({ ...ok, name: "   " }).error?.issues[0].message).toBe("required");
expect(profileSchema.safeParse({ ...ok, name: "x".repeat(201) }).error?.issues[0].message).toBe("tooLong");
expect(profileSchema.safeParse({ ...ok, phone: "1".repeat(41) }).error?.issues[0].message).toBe("tooLong");
expect(profileSchema.safeParse({ ...ok, address_my: "မ".repeat(251) }).success).toBe(false);
expect(profileSchema.safeParse({ ...ok, email: "not-an-email" }).error?.issues[0].message).toBe("invalidEmail");
expect(profileSchema.parse({ ...ok, email: "" }).email).toBe("");
expect(rulesSchema.safeParse({ attendance_mode: "day", school_week: "sun_thu" }).success).toBe(false);
expect(rulesSchema.parse({ attendance_mode: "period", school_week: "mon_sat" })).toEqual({ attendance_mode: "period", school_week: "mon_sat" });

const locked = "Per-period attendance needs the timetable, which isn't built yet.";
expect(settingsMessageKey(locked)).toBe("periodLocked");
expect(settingsMessageKey("toString")).toBeUndefined();
expect(isSettingsMessageKey("periodLocked")).toBe(true);
expect(isSettingsMessageKey("Ensure this field has no more than 40 characters.")).toBe(false);
expect(settingsFormErrors(new ApiError(400, { phone: ["Ensure this field has no more than 40 characters."], attendance_mode: [locked] }), PROFILE_FIELDS))
  .toEqual({ fields: { phone: "Ensure this field has no more than 40 characters." }, form: "periodLocked" });
expect(settingsFormErrors(new ApiError(400, { attendance_mode: [locked] }), RULES_FIELDS)).toEqual({ fields: { attendance_mode: "periodLocked" }, form: undefined });
expect(settingsFormErrors(new ApiError(400, { detail: "Nope." }), RULES_FIELDS)).toEqual({ fields: {}, form: "Nope." });
expect(settingsFormErrors(new ApiError(502, "<html>"), PROFILE_FIELDS)).toEqual({ fields: {}, form: undefined });
expect(settingsFormErrors(new Error("x"), PROFILE_FIELDS)).toEqual({ fields: {}, form: undefined });
```

  - `lib/audit-format.test.ts`: the exact `AUDIT_ACTIONS` list gets `"school_settings.updated"` appended at the end. The `arrayContaining` field list gets `"address_en", "address_my", "attendance_mode", "school_week"`. The existing label loops then cover both languages.
  - `lib/admin-nav.test.ts`: the test is renamed `"marks the dashboard, users, students, academics, finance and settings as built"` and expects `["dashboard", "users", "students", "academics", "finance", "settings"]`.
  - `app/admin/page.test.tsx`: the `me` fixture's school becomes `{ id: 1, name: "Demo School", name_my: "ဒီမို ကျောင်း" }`. The existing English test still finds "Demo School". New tests:
    - `shows the school's Burmese name in Burmese`: locale `my` → the text contains "ဒီမို ကျောင်း" and not "Demo School"
    - `falls back to the English school name when the Burmese one is blank`: `name_my: ""`, locale `my` → "Demo School"
  - `app/admin/users/[id]/page.test.tsx`: the `ADMIN` fixture's school gets `name_my: ""` (a type fix only).
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run lib/school-settings-form.test.ts lib/audit-format.test.ts lib/admin-nav.test.ts app/admin/page.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the types, the form module, the service, the nav flag, the audit-format additions, the dashboard header and the foundation e2e count. Then add **every** string in the table to both message files, and the `docs/i18n.md` entries.
- [ ] **Step 4: Run them to verify they pass.** Same command, plus `npx vitest run lib/messages-parity.test.ts`. Expected: PASS.
- [ ] **Step 5: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass. The sidebar now shows Settings without "Soon"; until Task 4 the link still opens the Coming soon page, which is expected.
- [ ] **Step 6: Commit.**

```bash
git add frontend/types/school-settings.ts frontend/types/api.ts frontend/lib/school-settings-form.ts \
  frontend/lib/school-settings-form.test.ts frontend/services/school-settings.ts \
  frontend/lib/audit-format.ts frontend/lib/audit-format.test.ts frontend/lib/admin-nav.ts frontend/lib/admin-nav.test.ts \
  frontend/e2e/foundation.spec.ts frontend/app/admin/page.tsx frontend/app/admin/page.test.tsx \
  "frontend/app/admin/users/[id]/page.test.tsx" frontend/messages/en.json frontend/messages/my.json docs/i18n.md
git commit -m "admin: school settings foundation (types, schema, service, strings, nav, Burmese school name)" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `/admin/settings` page: profile and rules cards

**Files:**
- Create: `frontend/app/admin/settings/page.tsx`, `frontend/app/admin/settings/ProfileCard.tsx`, `frontend/app/admin/settings/RulesCard.tsx`
- Test: `frontend/app/admin/settings/page.test.tsx`

**Interfaces:**
- Consumes: Task 3's `useSchoolSettings`, `useSaveSchoolSettings`, `SCHOOL_SETTINGS_KEY`, `profileSchema`, `rulesSchema`, `PROFILE_FIELDS`, `RULES_FIELDS`, `settingsFormErrors`, `isSettingsMessageKey`, the `SchoolSettings` type and every `admin.schoolSettings.*` string; `FormInput`, `Loading`, `EmptyState`, `Button`, `Label`; `ApiError`.
- Produces:
  - `export default function SchoolSettingsPage()`. Its header has `nav.settings` as the h1 and `subtitle` under it. Its states:
    - loading → `Loading`
    - `ApiError` 403 → `EmptyState` with `forbidden.*`
    - any other error → `EmptyState` with `role="alert"`, `loadError.*` and a `common.retry` button that refetches
    - data → `<ProfileCard settings={data} />` then `<RulesCard settings={data} />`, one column (`flex flex-col gap-(--space-6)`, `max-w-3xl`)
  - `ProfileCard({ settings }: { settings: SchoolSettings })`:
    - an RHF form with `zodResolver(profileSchema)`, its default values the six profile fields
    - `FormInput`s with these options: name required; the other five `optional`; email `type="email"`; phone `type="tel"`
    - the school code as a `readOnly` `FormInput` with `profile.codeHint`, not registered
    - `profile.hint` under the title
    - on submit, it sends **only** the six parsed profile fields
  - `RulesCard({ settings }: { settings: SchoolSettings })`:
    - two `<fieldset>`s with a `<legend>`, each a radio group controlled by `Controller` (ruling 8)
    - "Per period" is `disabled` when `!settings.period_attendance_ready`, with `rules.periodLocked` linked through `aria-describedby`
    - the school week group has `rules.weekHint`
    - on submit, it sends **only** `{ attendance_mode, school_week }`
  - Both cards share this behaviour:
    - Save is disabled and reads `saving` while the mutation is pending.
    - On success, the card resets the form to the saved values and shows `profile.saved` / `rules.saved` in a `role="status"` line (ruling 1). The line clears on the next edit.
    - On error, it calls `settingsFormErrors(err, <its fields>)` and runs `setError` per field. Each message `m` is shown as `isSettingsMessageKey(m) ? t(`errors.${m}`) : m`. The `form` message (or `errors.saveFailed` when there is neither) goes in a `role="alert"` line above Save.
    - Radios are stacked rows at least 40 px tall. Inputs are full width.

- [ ] **Step 1: Write the failing tests** in `page.test.tsx`. Use the harness of `app/admin/academics/page.test.tsx`: a real `QueryClient`, a mocked `fetch` answering by path and method, and `NextIntlClientProvider` with en or my. The fixture is `SETTINGS: SchoolSettings = { code: "e2e", name: "E2E Test School", name_my: "", address_en: "", address_my: "", phone: "", email: "", attendance_mode: "day", school_week: "mon_fri", period_attendance_ready: false, updated_at: null }`. PATCH answers echo `{ ...SETTINGS, ...body, updated_at: "2026-12-28T04:00:00Z" }` unless the test says otherwise.
  - `shows the profile and the rules from the API`: the h1 is "Settings"; "School name (English)" has value "E2E Test School"; "School code" has value "e2e" and is `readOnly`; "Once a day" and "Monday to Friday" are checked; the profile hint text is shown.
  - `disables Per period while the timetable isn't ready`: "Per period" is `disabled` and its `aria-describedby` element reads "Needs the timetable (coming soon)". With `period_attendance_ready: true` it is enabled.
  - `saves the profile card alone and refreshes the signed-in user`: spy `queryClient.invalidateQueries`. Type `" ဇီးကွက် "` in "School name (Burmese)" and `"09 111 222 333"` in "Phone", then click "Save profile". There is exactly one PATCH to `/api/admin/school-settings/`, with body `{"name":"E2E Test School","name_my":"ဇီးကွက်","address_en":"","address_my":"","phone":"09 111 222 333","email":""}` (no rules keys). Then `role="status"` reads "School profile saved." and `invalidateQueries` was called with `{ queryKey: ["me"] }`.
  - `checks the name before sending`: clear "School name (English)" and save → "Enter the school's name in English." with `aria-invalid="true"`, and no PATCH.
  - `saves the rules card alone`: choose "Monday to Saturday", then "Save rules" → one PATCH with body `{"attendance_mode":"day","school_week":"mon_sat"}`, and "School rules saved."
  - `keeps a stored Per period choice when saving the rules`: `attendance_mode: "period"`, locked. "Per period" is checked and disabled. Choose "Monday to Saturday" and save → the body is `{"attendance_mode":"period","school_week":"mon_sat"}`.
  - `shows server field errors on the right field, in the UI language`:
    - Locale en: the profile PATCH answers 400 `{"phone":["Ensure this field has no more than 40 characters."]}` → that text under "Phone", which has `aria-invalid="true"`; no status line.
    - Locale my: the rules PATCH answers 400 `{"attendance_mode":["Per-period attendance needs the timetable, which isn't built yet."]}` → the Burmese `errors.periodLocked` text is shown.
  - `shows a generic message when saving fails without field errors`: a 500 → "We couldn't save. Try again." in `role="alert"`, and the values typed stay in the form.
  - `shows a no-access state for a 403` → "You don't have access to school settings", and no form.
  - `offers a retry when the settings can't be loaded`: a 500 on GET → "We couldn't load the school settings" in `role="alert"`; clicking "Try again" fetches the GET again.
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run app/admin/settings`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `page.tsx`, `ProfileCard.tsx` and `RulesCard.tsx`.
- [ ] **Step 4: Run them to verify they pass.** Same command. Expected: PASS.
- [ ] **Step 5: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 6: Commit.**

```bash
git add frontend/app/admin/settings/page.tsx frontend/app/admin/settings/ProfileCard.tsx \
  frontend/app/admin/settings/RulesCard.tsx frontend/app/admin/settings/page.test.tsx
git commit -m "admin: school settings page with profile and rules cards" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Integration, end-to-end test, checks and PR text

**Files:**
- Create: `frontend/e2e/school-settings.spec.ts`
- Local only, never committed: `frontend/playwright.3100.config.ts`

**Interfaces:**
- Consumes: Tasks 1–4, merged into `dev/admin-settings`; the contract; `admin@e2e.zeeqwat.test` (password `Demo-pass-2026`).

- [ ] **Step 1: Check the merges.** On `admin/settings-e2e` (from `dev/admin-settings`), `git log --oneline -6` shows the four `--no-ff` merges, and `git status` is clean.
- [ ] **Step 2: Run the unit checks.** Run every backend check with `POSTGRES_DB=zeeqwat_settings`, then `cd frontend && npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass, and the build lists `/admin/settings`.
- [ ] **Step 3: Start a fresh e2e stack on 3100/8100.**
  - Create the empty database `zeeqwat_e2e_settings`.
  - In `backend/`, with `POSTGRES_DB=zeeqwat_e2e_settings` and `FRONTEND_URL=http://localhost:3100`: run `manage.py migrate`, then `manage.py seed_finance` (it ends with "Finance is ready.").
  - Start Django in the background with the same environment: `.venv/Scripts/python manage.py runserver 8100 --noreload`.
  - Start Next in the background from `frontend/`: `BACKEND_URL=http://localhost:8100 npm run dev -- -p 3100`.
  - Write `frontend/playwright.3100.config.ts`: import the default config and override `use.baseURL` to `"http://localhost:3100"`.
  - Warm `/login`, `/admin`, `/admin/settings` and `/admin/audit-log` once.
- [ ] **Step 4: Write `school-settings.spec.ts`.**
  - **Conventions.** Copy them from `academic-setup.spec.ts`: `RUN = Date.now().toString().slice(-6)`, `test.use({ actionTimeout: 10_000 })`, `signIn`, `atPath`, `fitsWidth`, and an `api(page)` helper that sends `X-CSRFToken` from the cookie.
  - **`test.afterEach` restores the E2E school** as the E2E admin. It PATCHes `{ name: "E2E Test School", name_my: "", address_en: "", address_my: "", phone: "", email: "", attendance_mode: "day", school_week: "mon_fri" }`. A failure is soft (`expect.soft`), so it never hides the test's own error. The seed's reset covers a fresh database; this hook covers reruns on the same one.
  - **`admin edits the school profile and rules`** (E2E admin):
    1. On `/admin`, click the sidebar's "Settings" link. It has no "Soon" tag, and it lands on `/admin/settings`.
    2. Fill "School name (English)" with `E2E School ${RUN}`, "School name (Burmese)" with `E2E ကျောင်း ${RUN}` and "Phone" with `09 ${RUN}`. Click "Save profile" → "School profile saved."
    3. Choose "Monday to Saturday" and click "Save rules" → "School rules saved." Check that "Per period" is disabled.
    4. Reload: the three values are kept and "Monday to Saturday" is checked.
    5. Go to `/admin`: the main area shows `E2E School ${RUN}` (the dashboard header reads the refreshed `me`).
    6. Open `/admin/audit-log?action=school_settings.updated` (the page reads `?action=`), or choose "School settings updated" in the page's action select. The newest row has that action.
    7. `GET /api/admin/audit-logs/?action=school_settings.updated` → the newest entry's `changes.school_week` equals `["mon_fri", "mon_sat"]`.
  - **`school settings fit a phone`**, inside `test.describe("on a phone", () => { test.use({ viewport: { width: 390, height: 844 } }); … })` (read-only, E2E admin). `/admin/settings` fits the width. The "Per period" label's top is below the "Once a day" label's bottom, so the radios stack. The "Save profile" button is inside the viewport's width.
- [ ] **Step 5: Run the new spec, then the whole suite, then the new spec again** with `--config playwright.3100.config.ts`. Expected: all green, including `foundation.spec.ts` with 8 unbuilt sections. The second run of the new spec checks that it's safe to rerun.
- [ ] **Step 6: Stop the two servers this task started**, by PID. Leave the database and report its name.
- [ ] **Step 7: Commit.** Don't add `playwright.3100.config.ts`.

```bash
git add frontend/e2e/school-settings.spec.ts
git commit -m "admin: school settings end-to-end tests" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 8: PR text in the report.** Don't open a PR; the controller does that at the wave merge. The report carries the title `Admin: School Settings (school profile and school-wide switches)` and a body with these parts:
  - a summary
  - the test results (pytest count, Vitest count, e2e spec count)
  - desktop and 390 px screenshots
  - **for Sai:** the `Letterhead` proposal from the spec's "Open for the team"; the demo values match; `school_profile` adds `email`
  - **for Chan:** read `attendance_mode` and `school_days` through the helpers
  - **for the owner:** the open `ProfileMenu` question, and the two departures from the approved spec: the success toast became an inline status line (ruling 1), and a stored `period` can be sent back unchanged while locked (ruling 2)
  - the Burmese native-review list (the `docs/i18n.md` subsection and the seeded names)
  - the wave-merge notes: the foundation count (this slice: 9 → 8), the README status line (ruling 9), North Demo School's Monday-to-Saturday week (Faculty Management's seed marks staff attendance Monday to Friday, which matters only if Faculty seeds North), and the adjacent-line conflicts expected in `AuditAction`, `audit-format.ts`, `seed_demo.py`, `config/urls.py`, the messages files and `docs/i18n.md`

  The body ends with the Claude Code line.
