# Admin Slice 5 (Guardians & Parent Links) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guardians become school records with an optional parent login, linked to students with a relation, a single fee payer and a "teachers may contact" choice. School admins manage them from the student dialog and a guardian list. Teammates get read helpers that apply the phone rule in one place.

**Architecture:**
- Backend: no new app. Two models (`Guardian`, `GuardianLink`) in `backend/apps/students/`, migration `students/0002_guardians.py`. Two viewsets on `AuditedSchoolViewSet` in `apps/students/api.py`. Read helpers in `apps/students/selectors.py`. Phone rule in `apps/students/phone.py`. Demo data in `_demo_guardians.py`.
- Frontend: types, service hooks, Zod schemas, the phone rule and every string in one foundation task. Then the student-dialog side (Guardians section, add/edit-link dialog, edit-details and login dialogs), then the guardian list at `/admin/students/guardians`.
- The backend and frontend tracks run **in parallel** against the **HTTP contract** below. One integration task adds the e2e test.

**Tech Stack:** Django 5.2 + DRF 3.18, PostgreSQL 17 (partial unique constraints), drf-spectacular, pytest-django. Next.js 16.5.3 App Router, TanStack Query 5, React Hook Form + Zod 4, next-intl, Vitest (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-guardians-design.md` (binding, including its builder's calls and the owner's confirmations of 2026-12-28: teachers see unticked guardians not at all; email follows the phone rule; "Teachers may contact" unticked by default; four relations; landlines refused).

**Revision: pre-flight fixes (2026-12-28).** Applied `.superpowers/sdd/2026-12-28-guardians/preflight-review.md` (0 Critical, 7 Important, 16 Minor):
- I-1: phones accept ASCII digits only (`[0-9]`, not Python's Unicode `\d`); fullwidth and Arabic-Indic cases in both phone tests
- I-2: every backend command runs the shared venv by absolute path (`PY=…`) from the worktree's `backend/`, with `POSTGRES_DB`
- I-3: the seed matches guardians by `(school, phone)`, oldest first, without `update_or_create`; a re-seed test with a shared seeded phone
- I-4: `children_for_parent` and `siblings` include inactive students and students who left (spec); the `world` fixture and expected lists are fixed
- I-5: after a guardian delete, focus goes to the page heading (`SearchBar` takes no ref and stays untouched)
- I-6: the duplicate-phone hint marks a match already linked to this student and gives it no "Link" button
- I-7: Review Focus 1 now says what the student-row lock does (both requests succeed in turn); the 400 is the backstop
- Minors: `stubApi`, not `mockApi`; a typed `labels` in the nav test; Zod `abort` on a required phone; the links prefetch for `other_students`; both student-sort keys; more cross-school write tests; `GUARDIAN_AUDIT_FIELDS` and `_clean` defined once; a `saveFailed` fallback; `guardian_contacts` never raises (another school's teacher, anonymous); duplicate message keys dropped; where the new keys go and the expected wave-merge conflicts; exact e2e button names and record names; `git add` for fixture fixes; why the `guardian_login_taken` seam exists; the stale "25 hashes" comment; `extend_schema_view` list parameters; the "keep typing" hint.

The task graph didn't change.

## Controller rulings / planner rulings

These are binding. Where one differs from the spec, it says why.

1. **`admin.academics.usedBy.guardianlink`** (one key outside `admin.guardians`). Deleting a student with guardian links goes through the existing `DeleteRecordModal` → `useDeleteErrorText`, which reads `admin.academics.usedBy.<model>`. Without this key the dialog shows the raw "guardianlink (2)". The guardian delete uses the same dialog. Task 4 adds it right after `usedBy.enrollment`.
2. **Nested errors.** `apiErrorToFieldErrors` (`lib/user-form.ts`) skips nested objects, so `{"new_guardian": {"phone": [...]}}` would vanish. Task 4 adds `linkErrorToFieldErrors` in `lib/guardian-form.ts`, which lifts `new_guardian.*` to top-level fields. Shared `lib/user-form.ts` isn't changed.
3. **Phone search needs its own normalizer.** `"09 123"` isn't a whole number, so `normalize_mm_phone` returns `None` for it. Task 1 adds `phone_search_fragment(text) -> str` next to it (digits made Latin, spaces and dashes removed, a leading `+959` becomes `09`; `""` when no digit is left).
4. **Guardian row `students[]` also carries `teachers_may_contact`.** The guardian dialog on the list page shows each student's badges ("Teachers may contact" / "Hidden from teachers"). This is an extra read-only field, so nothing breaks.
5. **`guardian_for_user` also needs role `parent`**, as `children_for_parent` does. The spec says "the helpers only treat a login as a parent while its role is `parent`".
6. **New users break existing counts.** `parent@e2e.zeeqwat.test` turns 25 users into 26. Task 3 updates `tests/test_seed_demo.py` (lines ~32, ~109 and the e2e roles dict) and `tests/test_seed_bulk.py` (lines ~83, ~110, ~148). Faculty Management or Settings may add accounts too, so **the controller fixes the combined number at wave merge**.
7. **`seed_bulk --remove` would crash** with a `ProtectedError` if an admin linked a guardian to a bulk student. Task 3 adds one line to `_remove` (`GuardianLink.objects.filter(student__in=students).delete()` before the students are deleted) and a test. The guardian records stay.
8. **Spectacular check.** `openapi-spec-validator` isn't installed, so `--validate` fails. The repo's way is `tests/test_models.py` (`spectacular --fail-on-warn`). Tasks also run `manage.py spectacular --fail-on-warn --file NUL` by hand.
9. **Guardian link list pagination:** `ReferencePagination` (200). A student or a guardian has only a few links, so the screens read one page. `guardians/` uses the default page size 20.
10. **Glossary.** The new Burmese terms go in the new "Guardians (admin slice 5)" subsection of `docs/i18n.md` "Please check", **not** as rows in the shared glossary table. Faculty and Settings are appending to that table at the same time.
11. **Extra frontend files** beyond the spec's list: `GuardianFormModal.tsx` (Edit details), `app/admin/students/guardians/GuardianDetailModal.tsx` (the list's guardian dialog), `app/admin/students/guardian-text.ts` (`useGuardianText`), and `UnlinkGuardianAccountModal`, which lives in `LinkGuardianAccountModal.tsx`. The Students page header (`app/admin/students/page.tsx`) gets the "Guardians" button. It is Admin's own file and no other slice touches it.
12. **Query keys.** `GUARDIANS_KEY = [...STUDENTS_KEY, "guardians"]`. Every student or academic change already invalidates `STUDENTS_KEY` (`services/academics.ts`), so a renamed or deleted student refreshes the guardian screens too. Guardian mutations invalidate `GUARDIANS_KEY` only.
13. **North demo guardian** (the spec doesn't name one): "U Aung Kyaw", father of Kyaw Kyaw (NDS-0001), phone `09000000020`, payer, may contact.
14. **Demo phones:** demo guardian *n* (1-based, in the spec table's order, with the 13 single guardians in their listed order) gets `f"0900000{n:04d}"`, so U Tun Tun is `09000000001` and U Htay Aung is `09000000019`. Only U Tun Tun has an email. Only the three names the spec gives have a `name_my`.
15. **Where new keys go, and expected wave-merge conflicts (pre-flight M-12).**
    - In both message files: `admin.guardians` right after `admin.students`; `nav.guardians` right after `nav.students`; `audit.actions.guardian` and `audit.actions.guardian_link` right after `audit.actions.student`; the four `audit.fields` right after `audit.fields.student`. These are mid-object, away from the ends where Faculty and Settings append.
    - The spec's claim that the `admin-nav.ts` line "doesn't conflict" is wrong. The Students line (33) becomes a `subPages` block next to Faculty's `built` flip on line 34, so git reports a small conflict. The controller resolves it at wave merge, along with the others listed in Task 7 Step 8.
16. **`guardian_login_taken` seam (pre-flight M-15, kept).** It is a module-level function with a docstring explaining that it exists so the race test can replace it. Inlining it, as students' `link_account` does, would leave the one-to-one backstop untested through the API.

## Dependency graph

```
Backend track                                     Frontend track
Task 1  models, phone rule, audit actions          Task 4  foundation: types, phone, schemas, services,
   │                                                  │      every string, audit labels, nav subPage
   ├──► Task 2  guardian + link API                   ▼
   │                                               Task 5  student dialog: Guardians section + dialogs
   └──► Task 3  read helpers, demo data, §7b          │
                                                      ▼
                                                   Task 6  guardian list page + guardian dialog
             Tasks 2, 3, 6 ──────────► Task 7  integration: e2e, full checks, PR text
```

- **Tasks 1 and 4 start together** (from the plan commit on `dev/admin-guardians`).
- **Tasks 2 and 3 start together** from the merged Task 1. They share no files.
- Task 5 starts from the merged Task 4, Task 6 from the merged Task 5. Task 6 reuses Task 5's dialogs, so it runs after Task 5.
- Task 7 runs on `dev/admin-guardians` after all six are merged.

## Global Constraints

The project rules in `docs/team-guide.md` (all of it) and `docs/i18n.md` bind every task.

**Scope (spec)**
- No new Django app. `config/settings.py`, `schools/api_base.py` and `types/api.ts` aren't touched. No sidebar item; no sidebar or layout component change.
- Shared files change only by the hooks in the spec's table, plus rulings 1, 6, 7 and 11. Nothing in `app/parents/**`, `app/faculty/**`, `app/finance/**`, `apps/finance/**` or another wave-1 slice's files.
- Strings only under `admin.guardians`, plus `nav.guardians`, `audit.actions.guardian.*`, `audit.actions.guardian_link.*`, `audit.fields.{guardian,relation,pays_fees,teachers_may_contact}` and ruling 1's key.
- Team-guide text only in the new **§7b**, after §7a and before "## 8. Tests". `AuditAction`: the 8 entries go **right after `STUDENT_ACCOUNT_UNLINKED`**, and likewise in `frontend/lib/audit-format.ts` (after `"student.account_unlinked"`; the 4 fields after `"student"`).
- `admin-nav.ts`: one `subPages` entry on Students. `admin-nav.test.ts` "marks … as built" and `e2e/foundation.spec.ts` stay **unchanged** (no `built` flag changes).

**Git and parallel work**
- Slice branch `dev/admin-guardians`, made from `dev/admin` after the controller commits this plan.
- Each task runs in its own git worktree on `admin/guardians-<short>`, branched from the slice branch, or from the merge commit of the tasks it depends on: `admin/guardians-models` (1), `admin/guardians-api` (2), `admin/guardians-helpers` (3), `admin/guardians-foundation` (4), `admin/guardians-student-dialog` (5), `admin/guardians-list` (6), `admin/guardians-e2e` (7). The controller merges each reviewed task into `dev/admin-guardians` with `git merge --no-ff`.
- **File ownership:** a task edits only the files in its **Files** block. **Task 4 owns `messages/*.json`.** Tasks 5 and 6 add a key only if one is truly missing, in both files, under their own groups only (Task 5: `section`, `card`, `actions`, `linkModal`, `unlinkLink`, `form`, `account`; Task 6: `list`, `detail`), and say so in the report.
- **Worktree setup:** `npm ci` in `frontend/` once; copy the repo-root `.env` into the worktree root (gitignored, never commit it); run `npx next typegen` (or a build) before the first `npx tsc --noEmit`. Never start a background process with a bare `&`.
- **Backend Python (controller ruling I-2).** A worktree has no `backend/.venv` (it is gitignored and exists only in the main checkout). Every backend command uses the shared venv by its absolute path, `PY=C:/Users/asus/project_zeequat/backend/.venv/Scripts/python`, is run from **the worktree's** `backend/` (so `-m pytest` and `manage.py` load the worktree's code), and sets `POSTGRES_DB`. Each command below is written as `POSTGRES_DB=<db> "$PY" …`. Set `PY` in the same shell call, or write the path out in full.
- **Test databases:** `POSTGRES_DB=zeeqwat_guardians` for Tasks 1 and 2, `POSTGRES_DB=zeeqwat_guardians2` for Task 3 (it runs beside Task 2).
- Commit messages: `admin: <what changed>`, a blank line, `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Each commit step lists its `git add` paths; never `git add -A` or a whole folder.

**Backend**
- Sessions + CSRF. Signed out **401**, wrong role **403** (`IsSchoolAdmin` via `AuditedSchoolViewSet`). Another school's id: **404** in the URL, **400** in a body (scoped querysets, fail-closed `SchoolScopedFieldsMixin`).
- Every model has `school` (`PROTECT`). Serializers leave `school` out and set `validators = []`; uniqueness is checked in `validate()` with the contract's messages, and `integrity_messages` covers races.
- Every create, update and delete is audited through `record_audit` (directly or via `AuditedSchoolViewSet`). A no-op update writes nothing. A blocked delete writes nothing.
- Annotate custom actions and `SerializerMethodField`s with `extend_schema` / `extend_schema_field` (schema generation runs with no request: `swagger_fake_view` guard as in `StudentViewSet` where `get_queryset` reads the user).
- Commands run from the worktree's `backend/`: `POSTGRES_DB=<db> "$PY" -m pytest -q -W error`.

**Frontend**
- Theme variables only; buttons 40 px; cards `rounded-(--card-radius)` with 24 px padding; body 14 px. 390 px: no page-level horizontal scroll.
- Every visible string in `messages/en.json` **and** `messages/my.json` (Myanmar Unicode, `-ပါသည်` / `-ပါ` register); parity and no-Zawgyi tests pass.
- Reuse `DataTable`, `Modal` (never raw `Dialog`), `FormInput`, `ToneBadge`, `SearchBar`, `Pagination`, `EmptyState`, `Loading`, `useUrlFilters` (page in `<Suspense>`), `DeleteRecordModal`, `FormAlert`, `placeServerErrors`, `nativeSelectClassName`, `localName`. Native checkboxes with a `Label`, as in `CurriculumGrid.tsx`.
- Names follow the display rule (`localName(full_name, name_my, locale)`). Phones render as `<a href="tel:09…">`.
- `apiFetch` for every call; 401 is handled globally (show `Loading`); 403 shows the "no access" `EmptyState`.
- The Admin portal never imports from `app/parents/**`: `lib/mm-phone.ts` is its own copy of the rule.
- Tests that change the URL mock `next/navigation` with `createNavigationMock` from `frontend/test/url-navigation-mock.ts` and set the start URL with `setTestUrl` in `beforeEach`.

**Checks**
- Backend, every backend task, from the worktree's `backend/` with `PY=C:/Users/asus/project_zeequat/backend/.venv/Scripts/python`: `POSTGRES_DB=<db> "$PY" -m pytest -q -W error`, `POSTGRES_DB=<db> "$PY" manage.py check`, `POSTGRES_DB=<db> "$PY" manage.py makemigrations --check --dry-run`, `POSTGRES_DB=<db> "$PY" manage.py spectacular --fail-on-warn --file NUL`. All pass.
- Frontend, every frontend task: `cd frontend && npm test && npx tsc --noEmit && npm run lint`. Tasks 4 and 7 also run `npm run build`.
- Known flake: `app/admin/users/CreateUserModal.test.tsx` can time out under CPU load. If only it fails, rerun it alone (`npx vitest run app/admin/users/CreateUserModal.test.tsx`) before concluding anything.

**Servers and e2e (Task 7 only)**
- Ports 3000 and 8000 belong to another project: never use or stop them. ZeeQwat e2e runs on **3100/8100**: Django with `FRONTEND_URL=http://localhost:3100` and `runserver 8100 --noreload`; Next with `BACKEND_URL=http://localhost:8100 npm run dev -- -p 3100`; a local, uncommitted `frontend/playwright.3100.config.ts` overriding `use.baseURL` to `http://localhost:3100`; a **fresh database** (`migrate`, then `seed_finance`, which runs `seed_demo` first). Warm the pages once before the run. Stop only the servers Task 7 started, by PID.
- E2E is lockout-safe (successful sign-ins only), independent of test order, and safe to rerun on the same database (names carry `RUN`).
- The full suite (every spec file) must pass.

## Review Focus

1. **Two admins tick "pays the fees" for different guardians of one student at the same moment.** Expected: exactly one payer. The student-row lock runs the two requests one after the other, so the later one moves the payer from the earlier one: both answer 200, and there are two `pays_fees` audit entries. If a write ever skips the lock, the partial unique constraint answers `400 {"detail": "Another guardian was just made the fee payer. Reload and try again."}`, with no 500 and no orphan guardian. Tests: Task 2 `test_moving_the_payer_locks_the_student_row` (the lock), `test_payer_race_returns_detail_and_leaves_no_guardian` (the backstop).
2. **"Add guardian" pressed twice quickly on the new-guardian form.** Expected: one POST, so one guardian record, not two duplicates. A disabled button alone is late by one render, so a synchronous `useRef` flag guards the submit. Test: Task 5 `sends one request when Add guardian is pressed twice`.
3. **A bad phone in the new-guardian form comes back from the server** (`{"new_guardian": {"phone": [...]}}`). Expected: the message on the Phone field in the UI language, never dropped. Tests: Task 4 `linkErrorToFieldErrors` asserts; Task 5 `puts the server's phone error on the phone field`.
4. **Deleting a student who still has guardians.** Expected: "Can't delete this. It is still used by: enrolments (1), guardian links (2)" in the UI language (no raw `guardianlink`), and nothing deleted. Tests: Task 2 `test_student_delete_blocked_by_guardian_links`; Task 5 `names guardian links when a student can't be deleted`.
5. **A linked parent login whose role is later changed in Users** (Part 2 allows it). Expected: the link stays, but `children_for_parent`, `parent_can_see_student` and `guardian_for_user` give nothing. Test: Task 3 `test_parent_helpers_need_a_parent_role_and_a_guardian_record`.

## HTTP contract (both tracks build against this)

Everything is under `/api/admin/`, school admins only. Updates are PATCH; delete is 204. Errors: field errors `400 {"<field>": ["<msg>"]}`; rules and races `400 {"detail": "<msg>"}`; blocked delete `400 {"detail": "Can't delete this <verbose name>. It is still used by: …", "used_by": {...}}`; a non-integer filter `400 {"<param>": ["Enter a whole number."]}`.

| Endpoint | Request | Response |
|---|---|---|
| `GET guardians/?search=&page=` | `search` matches `full_name`, `name_my`, `email` (icontains) or `phone` icontains `phone_search_fragment(search)` when that isn't `""` | `{count, next, previous, results: [GuardianRow]}`, page size 20, order `full_name`, `phone`, `id` |
| `POST guardians/` | `{full_name, name_my?, phone, email?}` | 201 `GuardianRow` |
| `GET / PATCH / DELETE guardians/{id}/` | PATCH: any of `full_name, name_my, phone, email` | `GuardianRow`; DELETE 204, or 400 blocked delete with `used_by: {"guardianlink": n}` |
| `POST guardians/{id}/link-account/` | `{user}` | 200 `GuardianRow` |
| `POST guardians/{id}/unlink-account/` | none | 200 `GuardianRow` |
| `GET guardians/account-options/` | — | plain array `[{id, full_name, email}]`: active `parent` users of this school with no guardian record, by `full_name`, `email` |
| `GET guardian-links/?student=&guardian=` | — | `{count, next, previous, results: [LinkRow]}`, page size 200, order `-pays_fees`, `guardian__full_name`, `guardian__phone`, `id` |
| `POST guardian-links/` | `{student, relation, pays_fees?, teachers_may_contact?}` plus exactly one of `guardian` (id) or `new_guardian` (`{full_name, name_my?, phone, email?}`) | 201 `LinkRow` |
| `PATCH guardian-links/{id}/` | any of `relation, pays_fees, teachers_may_contact`; sent `student`, `guardian`, `new_guardian` are ignored | 200 `LinkRow` |
| `DELETE guardian-links/{id}/` | — | 204 (unlinking; always allowed) |

- **GuardianRow:** `{id, full_name, name_my, phone, email, user: {id, full_name, email} | null, students: [{id, full_name, name_my, admission_no, is_active, relation, pays_fees, teachers_may_contact}]}`. `students` is sorted by `full_name`, then `admission_no`. `user` and `students` are read-only.
- **LinkRow:** `{id, student, guardian, relation, pays_fees, teachers_may_contact, guardian_detail: {id, full_name, name_my, phone, email, user: {id, full_name, email} | null}, student_name, student_name_my, student_admission_no, other_students: [{id, full_name, name_my}]}`. `other_students` = the guardian's other linked students, by name.
- `phone` is always saved and returned as `09` + 7–9 digits. `email` is saved lowercase; `name_my` and `email` default to `""` (never null).
- `relation` ∈ `mother | father | grandparent | guardian`. `pays_fees` and `teachers_may_contact` default `false`.
- Ticking `pays_fees` (create or PATCH) **moves** the payer: the student's other payer link is unticked in the same transaction.
- A link may be added to an inactive student.

**Exact messages** (backend constants; the frontend maps each to the `admin.guardians` key shown). Two of them have the same text as a Zod error, so they reuse the `errors.*` key instead of a duplicate `messages.*` one (pre-flight M-11):

| Message | Returned as | Key |
|---|---|---|
| Enter a Myanmar mobile number, such as 09 123 456 789. | `phone`, or `new_guardian.phone` | `errors.phoneInvalid` |
| This guardian is already linked to this student. | `guardian` / `detail` (race, `guardian_link_unique`) | `messages.alreadyLinked` |
| Choose an existing guardian or enter a new one. | `guardian` | `errors.chooseGuardian` |
| Another guardian was just made the fee payer. Reload and try again. | `detail` (race, `one_fee_payer_per_student`) | `messages.payerRace` |
| This account is already linked to another guardian. | `detail` | `messages.accountTaken` |
| Unlink the current account first. | `detail` | `messages.unlinkFirst` |
| This guardian has no linked account. | `detail` | `messages.noAccount` |

**Audit:** `guardian.created|updated|deleted` with `full_name, name_my, phone, email`; `guardian.account_linked|account_unlinked` with `{"user": [old email, new email]}`; `guardian_link.created|updated|deleted` with `student, guardian, relation, pays_fees, teachers_may_contact` (foreign keys as ids). Unticking the old payer writes `guardian_link.updated` `{"pays_fees": [true, false]}` on that link.

## File Structure

```
backend/apps/students/phone.py                 normalize_mm_phone, phone_search_fragment, PHONE_INVALID (T1)
backend/apps/students/models.py                + GuardianRelation, Guardian, GuardianLink (T1)
backend/apps/students/migrations/0002_guardians.py   generated (T1)
backend/apps/students/admin.py                 + GuardianAdmin, GuardianLinkAdmin (T1)
backend/apps/audit/models.py                   + 8 AuditAction entries after STUDENT_ACCOUNT_UNLINKED (T1)
backend/tests/guardian_factories.py            make_guardian, link_guardian (T1)
backend/apps/students/serializers.py           + GuardianInputSerializer, GuardianSerializer, GuardianLinkSerializer,
                                                 LinkGuardianAccountSerializer, row serializers (T2)
backend/apps/students/services.py              + create_guardian, move_fee_payer, link/unlink_guardian_account (T2)
backend/apps/students/api.py                   + GuardianViewSet, GuardianLinkViewSet (T2)
backend/config/urls.py                         + two register lines, import (T2)
backend/apps/students/selectors.py             + GuardianContact and the seven helpers (T3)
backend/apps/accounts/management/commands/_demo_guardians.py   seed_guardians (T3)
backend/apps/accounts/management/commands/seed_demo.py         import, call, E2E parent line (T3)
backend/apps/accounts/management/commands/seed_bulk.py         one line in _remove (T3, ruling 7)
docs/team-guide.md                             new §7b (T3)
frontend/lib/mm-phone.ts                       normalizePhone (T4)
frontend/types/guardians.ts                    row and input types (T4)
frontend/lib/guardian-form.ts                  Zod schemas, RELATIONS, linkErrorToFieldErrors, small helpers (T4)
frontend/services/guardians.ts                 query and mutation hooks (T4)
frontend/app/admin/students/guardian-text.ts   useGuardianText (T4)
frontend/lib/audit-format.ts, lib/admin-nav.ts, messages/*.json, docs/i18n.md   (T4)
frontend/app/admin/students/GuardiansSection.tsx, GuardianLinkModal.tsx, GuardianFormModal.tsx,
  LinkGuardianAccountModal.tsx (+ UnlinkGuardianAccountModal)   (T5)
frontend/app/admin/students/guardians/page.tsx, guardians/GuardianDetailModal.tsx   (T6)
frontend/e2e/guardians.spec.ts                 (T7)
```

---

# Backend track

### Task 1: Guardian models, phone rule and audit actions

**Files:**
- Create: `backend/apps/students/phone.py`, `backend/apps/students/migrations/0002_guardians.py` (generated: `makemigrations students --name guardians`), `backend/tests/guardian_factories.py`
- Modify: `backend/apps/students/models.py`, `backend/apps/students/admin.py`, `backend/apps/audit/models.py`
- Test: `backend/tests/test_guardian_models.py`

**Interfaces:**
- Consumes: `Student`, `School`, `User`; factories `make_student` (`tests/academic_factories.py`).
- Produces, `apps/students/phone.py`:
  - `PHONE_INVALID = "Enter a Myanmar mobile number, such as 09 123 456 789."`
  - `_clean(text: str) -> str` (private, used by both functions below; pre-flight M-8): Burmese digits U+1040–1049 → Latin; remove whitespace, `-` and U+2010–2015.
  - `normalize_mm_phone(text: str) -> str | None`: `_clean`, then match `^(?:\+959|09)([0-9]{7,9})$`; return `"09" + digits`, else `None`. Use `[0-9]` (or `re.ASCII`), **never `\d`**: Python's `\d` matches every Unicode digit, so fullwidth or Arabic-Indic digits would be saved as they are (pre-flight I-1). The same rule as `normalizePhone` in `app/parents/_lib/payment-rules.ts`.
  - `phone_search_fragment(text: str) -> str`: `_clean`, then a leading `+959` becomes `09`. Returns `""` when the result has no `[0-9]` digit.
- Produces, `apps/students/models.py`:
  - `GuardianRelation(TextChoices)`: `MOTHER = "mother", "Mother"`, `FATHER = "father", "Father"`, `GRANDPARENT = "grandparent", "Grandparent"`, `GUARDIAN = "guardian", "Other guardian"`.
  - `Guardian(school FK PROTECT related_name="guardians", full_name Char(150), name_my Char(150, blank, default ""), phone Char(20), email EmailField(blank, default ""), user OneToOne(User, null, blank, SET_NULL, related_name="guardian_record"), created_at auto_now_add)`. `ordering = ["full_name", "phone"]`, `verbose_name = "guardian"`. `__str__`: `f"{full_name} ({phone})"`. No unique constraint on phone or email.
  - `GuardianLink(school FK PROTECT related_name="guardian_links", student FK Student PROTECT related_name="guardian_links", guardian FK Guardian PROTECT related_name="links", relation Char(20, choices=GuardianRelation), pays_fees bool=False, teachers_may_contact bool=False, created_at auto_now_add)`. `verbose_name = "guardian link"` (so the plural is "guardian links"). Constraints: `UniqueConstraint(fields=["student", "guardian"], name="guardian_link_unique")`, `UniqueConstraint(fields=["student"], condition=Q(pays_fees=True), name="one_fee_payer_per_student")`.
  - Both registered in Django admin with `list_filter = ["school"]`.
- Produces, `apps/audit/models.py`, inserted right after `STUDENT_ACCOUNT_UNLINKED`: `GUARDIAN_CREATED = "guardian.created", "Guardian created"`, `GUARDIAN_UPDATED`, `GUARDIAN_DELETED`, `GUARDIAN_ACCOUNT_LINKED = "guardian.account_linked", "Guardian account linked"`, `GUARDIAN_ACCOUNT_UNLINKED`, `GUARDIAN_LINK_CREATED = "guardian_link.created", "Guardian linked to student"`, `GUARDIAN_LINK_UPDATED = "guardian_link.updated", "Guardian link updated"`, `GUARDIAN_LINK_DELETED = "guardian_link.deleted", "Guardian unlinked from student"`. (`action` has no `choices`: no audit migration.)
- Produces, `tests/guardian_factories.py` (import as `from guardian_factories import make_guardian`):
  - `make_guardian(school, full_name="Daw Mya Mya", phone="09123456789", name_my="", email="", user=None) -> Guardian`
  - `link_guardian(student, guardian, relation="mother", pays_fees=False, teachers_may_contact=False) -> GuardianLink` (school from the student)

- [ ] **Step 1: Write the failing tests** in `tests/test_guardian_models.py`.

```python
@pytest.mark.parametrize("typed, saved", [
    ("09123456789", "09123456789"), ("09 123 456 789", "09123456789"), ("+959123456789", "09123456789"),
    ("+95 9 123-456-789", "09123456789"), ("၀၉၁၂၃၄၅၆၇၈၉", "09123456789"), ("091234567", "091234567"),
    (" 09‑1234‑5678 ", "0912345678"),  # U+2011 dashes
])
def test_normalize_mm_phone_accepts(typed, saved):
    assert normalize_mm_phone(typed) == saved

@pytest.mark.parametrize("typed", ["", "0912345", "091234567890", "01 234 567", "+9501234567", "09abc456789", "9123456789",
                                   "０９１２３４５６７８９", "09١٢٣٤٥٦٧٨٩"])  # fullwidth and Arabic-Indic digits
def test_normalize_mm_phone_refuses(typed):
    assert normalize_mm_phone(typed) is None

def test_phone_search_fragment():
    assert [phone_search_fragment(t) for t in ("09 123", "+959123", "+95 9 123", "၀၉၁၂၃", "Daw Mya", "")] == \
        ["09123", "09123", "09123", "09123", "", ""]

def test_relation_codes_and_labels():
    assert GuardianRelation.values == ["mother", "father", "grandparent", "guardian"]
    assert GuardianRelation.GUARDIAN.label == "Other guardian"

def test_guardian_link_unique_per_student_and_guardian(school):
    s, g = make_student(school), make_guardian(school)
    link_guardian(s, g)
    with pytest.raises(IntegrityError):
        link_guardian(s, g, relation="father")

def test_one_fee_payer_per_student(school):
    s1, s2 = make_student(school, "DPS-0001"), make_student(school, "DPS-0002", full_name="Su Myat Noe")
    g1, g2 = make_guardian(school), make_guardian(school, "U Tun Tun", "09000000001")
    link_guardian(s1, g1, pays_fees=True); link_guardian(s2, g1, pays_fees=True)   # one payer per student, not per guardian
    link_guardian(s1, g2)                                                          # a second non-payer is fine
    with pytest.raises(IntegrityError):
        GuardianLink.objects.filter(student=s1, guardian=g2).update(pays_fees=True)

def test_links_protect_student_and_guardian(school):
    s, g = make_student(school), make_guardian(school); link_guardian(s, g)
    for obj in (s, g):
        with pytest.raises(ProtectedError):
            obj.delete()

def test_a_login_belongs_to_one_guardian(school, make_user):
    p = make_user("p@demo.test", role=Role.PARENT); make_guardian(school, user=p)
    with pytest.raises(IntegrityError):
        make_guardian(school, "Other", "09000000002", user=p)

def test_deleting_a_login_keeps_the_guardian(school, make_user):
    p = make_user("p@demo.test", role=Role.PARENT); g = make_guardian(school, user=p)
    p.delete(); g.refresh_from_db()
    assert g.user is None

def test_guardians_sort_by_name_then_phone(school):
    b = make_guardian(school, "U Ba", "09000000002"); a2 = make_guardian(school, "Daw Aye", "09000000009")
    a1 = make_guardian(school, "Daw Aye", "09000000001")
    assert list(Guardian.objects.all()) == [a1, a2, b]

def test_guardian_audit_actions_follow_student_account_unlinked():
    values = list(AuditAction.values); i = values.index("student.account_unlinked")
    assert values[i + 1:i + 9] == [
        "guardian.created", "guardian.updated", "guardian.deleted", "guardian.account_linked",
        "guardian.account_unlinked", "guardian_link.created", "guardian_link.updated", "guardian_link.deleted",
    ]
```

- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_guardians "$PY" -m pytest tests/test_guardian_models.py -q -W error`. Expected: ImportError.
- [ ] **Step 3: Implement** `phone.py`, the models, Django admin registration, the audit entries and the factories, then `POSTGRES_DB=zeeqwat_guardians "$PY" manage.py makemigrations students --name guardians`.
- [ ] **Step 4: Run the tests and all checks** (Global Constraints, backend). Expected: all pass, `makemigrations --check` reports no changes.
- [ ] **Step 5: Commit.**

```bash
git add backend/apps/students/phone.py backend/apps/students/models.py backend/apps/students/admin.py \
  backend/apps/students/migrations/0002_guardians.py backend/apps/audit/models.py \
  backend/tests/guardian_factories.py backend/tests/test_guardian_models.py
git commit -m "admin: guardian and guardian link models, Myanmar phone rule, guardian audit actions" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Guardian and guardian link API

**Files:**
- Modify: `backend/apps/students/serializers.py`, `backend/apps/students/services.py`, `backend/apps/students/api.py`, `backend/config/urls.py`
- Test: `backend/tests/test_guardians_api.py`, `backend/tests/test_guardian_links_api.py`

**Interfaces:**
- Consumes: Task 1's models, `normalize_mm_phone`, `phone_search_fragment`, `PHONE_INVALID`, `AuditAction.GUARDIAN_*`, factories; `AuditedSchoolViewSet`, `RuleError`, `ReferencePagination`, `int_param`, `SchoolScopedSerializer`, `SchoolScopedFieldsMixin` (`schools/api_base.py`); `PersonOptionSerializer` (`academics/serializers.py`); `record_audit`; `get_client_ip`; existing `UNLINK_FIRST` in `services.py`.
- Produces, `serializers.py`:
  - constants `GUARDIAN_ALREADY_LINKED`, `CHOOSE_GUARDIAN`, `PAYER_RACE` (exact text in the contract)
  - `GuardianInputSerializer(ModelSerializer)`: model `Guardian`, fields `full_name, name_my, phone, email`, `validators = []`. `validate_phone` → `normalize_mm_phone` or `ValidationError(PHONE_INVALID)`. `validate_email` → lowercased. Used nested as `new_guardian`.
  - `GuardianStudentSerializer` (read-only rows of `students`), `OtherStudentSerializer` (`id, full_name, name_my`), `GuardianDetailSerializer` (`id, full_name, name_my, phone, email, user`)
  - `GuardianSerializer(SchoolScopedFieldsMixin, GuardianInputSerializer)`: adds `id`, `user = PersonOptionSerializer(read_only=True)`, `students` (`SerializerMethodField`, `extend_schema_field(GuardianStudentSerializer(many=True))`). It reads the viewset's prefetched links when present, else queries.
  - `GuardianLinkSerializer(SchoolScopedSerializer)`: fields per LinkRow plus write-only `new_guardian = GuardianInputSerializer(required=False, write_only=True)`. `guardian` has `required=False`. `school_querysets`: `student` and `guardian` filtered by school. `get_fields`: on an instance, `student` and `guardian` become read-only `PrimaryKeyRelatedField`s and `new_guardian` is dropped, as `EnrollmentSerializer` does. `validate()` on create: exactly one of `guardian` / `new_guardian`, else `{"guardian": [CHOOSE_GUARDIAN]}`; an existing guardian already linked to the student, else `{"guardian": [GUARDIAN_ALREADY_LINKED]}`.
  - `LinkGuardianAccountSerializer(SchoolScopedFieldsMixin, Serializer)`: `user` scoped to `User.objects.filter(school=school, role=Role.PARENT, is_active=True)`.
- Produces, `services.py`:
  - `GUARDIAN_ACCOUNT_TAKEN`, `GUARDIAN_NO_ACCOUNT` (contract text)
  - `GUARDIAN_AUDIT_FIELDS = ("full_name", "name_my", "phone", "email")`: defined once and used by `create_guardian` and by `GuardianViewSet.audit_fields`, so the two `guardian.created` paths can't drift (pre-flight M-7)
  - `create_guardian(*, actor, school, data: dict, ip: str | None = None) -> Guardian`: creates it and audits `guardian.created` with `{field: [None, value]}` for `GUARDIAN_AUDIT_FIELDS`.
  - `move_fee_payer(*, actor, student, keep: GuardianLink | None, ip: str | None = None) -> None`: `Student.objects.select_for_update().get(pk=student.pk)`, then each other `pays_fees=True` link of the student (excluding `keep`) is set to `False` and audited `guardian_link.updated` `{"pays_fees": [True, False]}`.
  - `guardian_login_taken(user) -> bool`: another guardian already holds this login. A module-level function, with a one-line docstring saying it exists so the race test can replace it (ruling 16).
  - `link_guardian_account(*, actor, guardian, user, ip=None) -> Guardian` and `unlink_guardian_account(*, actor, guardian, ip=None) -> Guardian`: the same shape as `link_account` / `unlink_account` (lock the user, then the guardian; `UNLINK_FIRST`, `GUARDIAN_ACCOUNT_TAKEN`, the one-to-one as backstop; `GUARDIAN_NO_ACCOUNT`). Audit `{"user": [None, email]}` / `{"user": [email, None]}`.
- Produces, `api.py`:
  - Both viewsets set a class-level `queryset` (so drf-spectacular can type the `{id}` path parameter) and declare their list parameters with `extend_schema_view`, as `StudentViewSet` / `EnrollmentViewSet` do: `search` on guardians; `student` and `guardian` (int) on links (pre-flight M-16).
  - `GuardianViewSet(AuditedSchoolViewSet)`: `audit_name = "guardian"`, `audit_fields = GUARDIAN_AUDIT_FIELDS`. `get_queryset` (with the `swagger_fake_view` guard): `select_related("user")`, prefetch links (only this school's) with their students ordered by `student__full_name`, then `student__admission_no` (the contract's order), then `search` (contract), order `full_name, phone, id`. Actions `link-account`, `unlink-account` (each calls `get_object()` before reading the body) and `account-options` (`pagination_class=None`, `PersonOptionSerializer(many=True)`), annotated like `StudentViewSet`'s.
  - `GuardianLinkViewSet(AuditedSchoolViewSet)`: `audit_name = "guardian_link"`, `audit_fields = ("student", "guardian", "relation", "pays_fees", "teachers_may_contact")`, `pagination_class = ReferencePagination`, `integrity_messages = {"guardian_link_unique": GUARDIAN_ALREADY_LINKED, "one_fee_payer_per_student": PAYER_RACE}`. List filters `student` and `guardian` through `int_param`; order per contract.
    - Queryset (pre-flight M-4): `select_related("guardian__user", "student")` plus `Prefetch("guardian__links", queryset=GuardianLink.objects.filter(school=<user's school>).select_related("student").order_by("student__full_name", "student__admission_no"))`. `other_students` reads that prefetch and leaves out this link's student, so a list costs a fixed number of queries. Only the school's links are read, as defence in depth for the cross-school anti-goal. A row without the prefetch (create and update responses) queries the same way.
    - `before_save(serializer)`: pop `new_guardian` and replace it with `services.create_guardian(...)`; then, when the saved `pays_fees` is true, `services.move_fee_payer(student=…, keep=serializer.instance)`. Both run inside the base class's atomic block, so a failed link rolls back the new guardian and the unticking.
- Produces, `config/urls.py`: `GuardianLinkViewSet, GuardianViewSet` added to the `apps.students.api` import; `admin_router.register("guardians", GuardianViewSet, basename="admin-guardians")` and `admin_router.register("guardian-links", GuardianLinkViewSet, basename="admin-guardian-links")` after `enrollments`.

- [ ] **Step 1: Write the failing tests.** `GUARDIANS = "/api/admin/guardians/"`, `LINKS = "/api/admin/guardian-links/"`. Use `admin_client`, `make_user`, `make_student`, `make_guardian`, `link_guardian`; audit rows via `AuditLog.objects.filter(action=...)`.
  - `test_guardians_api.py`:
    - `test_signed_out_is_401_and_other_roles_403`: parametrize every endpoint and method in the contract (list, create, retrieve, patch, delete, link-account, unlink-account, account-options, links list/create/patch/delete). Anonymous → 401; `finance`, `faculty`, `parent` users → 403.
    - `test_guardian_row_shape`: a guardian with user `p` (role parent) and links to "Su Myat Noe" (payer, contact) and "Aung Myat" (mother) → `r.data == {"id": g.id, "full_name": "Daw Mya Mya", "name_my": "ဒေါ်မြမြ", "phone": "09123456789", "email": "", "user": {"id": p.id, "full_name": p.full_name, "email": p.email}, "students": [{"id": aung.id, "full_name": "Aung Myat", "name_my": "", "admission_no": "DPS-0001", "is_active": True, "relation": "mother", "pays_fees": False, "teachers_may_contact": False}, {…"Su Myat Noe"…, "pays_fees": True, "teachers_may_contact": True}]}`.
    - `test_create_normalizes_phone_lowercases_email_and_audits`: POST `{"full_name": "Daw Mya Mya", "phone": "+95 9 123-456-789", "email": "Mya@Example.COM"}` → 201 with `phone == "09123456789"`, `email == "mya@example.com"`, `name_my == ""`; one `guardian.created` with `changes == {"full_name": [None, "Daw Mya Mya"], "name_my": [None, ""], "phone": [None, "09123456789"], "email": [None, "mya@example.com"]}`.
    - `test_landline_and_short_numbers_are_refused`: `"01 234 567"` and `"0912345"` → `400 {"phone": [PHONE_INVALID]}`.
    - `test_phone_and_email_are_not_unique`: two guardians with the same phone and email → both 201.
    - `test_search_by_name_burmese_name_email_and_phone_in_any_format`: g (`"Daw Mya Mya"`, `"ဒေါ်မြမြ"`, `09123456789`, `mya@example.com`), plus another guardian `09999999999`. Each of `"09 123"`, `"+959123"`, `"၀၉၁၂၃"`, `"mya mya"`, `"မြမြ"`, `"MYA@"` → exactly `[g.id]`; `"0998"` → `[]`.
    - `test_list_is_school_scoped_and_paginated`: another school's guardian isn't listed; 21 guardians → `count == 21`, 20 results.
    - `test_another_schools_guardian_is_404_for_every_route` (pre-flight M-6): on `other.id`, GET, PATCH `{"full_name": "X"}`, DELETE, `link-account` and `unlink-account` each → 404; afterwards `other` is unchanged (same name, still has its login, still exists) and no audit entry was written.
    - `test_update_audits_only_real_changes`: PATCH `{"phone": "09 123 456 789"}` (same number) → 200 and no `guardian.updated`; PATCH `{"full_name": "Daw Mya Mya Win"}` → one entry `{"full_name": ["Daw Mya Mya", "Daw Mya Mya Win"]}`; PATCH `{"user": p1.id}` → 200, `user` still null and no audit entry (the login changes only through `link-account`).
    - `test_delete_guardian_with_links_is_blocked`: two links → `400 {"detail": "Can't delete this guardian. It is still used by: guardian links (2).", "used_by": {"guardianlink": 2}}`; no `guardian.deleted`.
    - `test_delete_unlinked_guardian`: 204; one `guardian.deleted`.
    - `test_student_delete_blocked_by_guardian_links`: a student with one enrolment (`enrol`) and two links → `DELETE /api/admin/students/{id}/` gives `400 {"detail": "Can't delete this student. It is still used by: enrolments (1), guardian links (2).", "used_by": {"enrollment": 1, "guardianlink": 2}}`.
    - `test_account_options_lists_free_active_parents_of_this_school`: free parent `p1`, linked parent `p2`, inactive parent `p3`, another school's parent, a student user → `r.data == [{"id": p1.id, "full_name": p1.full_name, "email": "p1@demo.test"}]` (a list, not a page).
    - `test_link_account_links_and_audits`: → 200, `r.data["user"]["email"] == "p1@demo.test"`; `guardian.account_linked` with `{"user": [None, "p1@demo.test"]}`.
    - `test_link_account_requires_an_active_parent_of_this_school`: parametrize faculty role, inactive parent, other school's parent → 400 with `"user" in r.data`; guardian still unlinked.
    - `test_link_account_refuses_a_taken_login`: `p1` on g1, link to g2 → `400 {"detail": "This account is already linked to another guardian."}`.
    - `test_link_account_asks_to_unlink_first`: g1 has `p1`; link `p2` → `400 {"detail": "Unlink the current account first."}`.
    - `test_link_account_race_is_caught`: `p1` on g1; `monkeypatch.setattr(services, "guardian_login_taken", lambda user: False)`; link `p1` to g2 → the one-to-one fires and the answer is `400 {"detail": GUARDIAN_ACCOUNT_TAKEN}`; g2 still unlinked.
    - `test_unlink_account_keeps_the_guardian_and_audits`: → 200 `user is None`; `{"user": ["p1@demo.test", None]}`. Again → `400 {"detail": "This guardian has no linked account."}`.
  - `test_guardian_links_api.py`:
    - `test_create_link_with_an_existing_guardian`: POST `{"student": s.id, "guardian": g.id, "relation": "mother"}` → 201; `pays_fees` and `teachers_may_contact` are False; `guardian_detail["phone"] == "09123456789"`; `student_name == "Aung Myat"`, `student_admission_no == "DPS-0001"`; `other_students == []`; one `guardian_link.created` with `{"student": [None, s.id], "guardian": [None, g.id], "relation": [None, "mother"], "pays_fees": [None, False], "teachers_may_contact": [None, False]}`.
    - `test_create_link_with_a_new_guardian`: POST `new_guardian {"full_name": "U Tun Tun", "phone": "09 000 000 001"}`, `relation "father"`, `pays_fees true` → 201; `Guardian.objects.get().phone == "09000000001"`; audit actions for this request, oldest first, `["guardian.created", "guardian_link.created"]`.
    - `test_new_guardian_errors_are_nested`: `new_guardian.phone "123"` → `400 {"new_guardian": {"phone": [PHONE_INVALID]}}`; `Guardian.objects.count() == 0`.
    - `test_exactly_one_of_guardian_or_new_guardian`: both → `400 {"guardian": [CHOOSE_GUARDIAN]}`; neither → the same.
    - `test_already_linked`: → `400 {"guardian": ["This guardian is already linked to this student."]}`.
    - `test_already_linked_race_returns_detail`: monkeypatch `GuardianLinkSerializer.validate` to return attrs unchanged → `400 {"detail": GUARDIAN_ALREADY_LINKED}`; one link.
    - `test_payer_race_returns_detail_and_leaves_no_guardian`: an existing payer link on `s`; monkeypatch `services.move_fee_payer` to do nothing; POST with `new_guardian` and `pays_fees true` → `400 {"detail": "Another guardian was just made the fee payer. Reload and try again."}`; guardian count unchanged; no audit entry from this request.
    - `test_other_schools_ids_in_the_body_are_400`: another school's student → 400 with `"student" in r.data`; another school's guardian → 400 with `"guardian" in r.data`. Another school's link id in the URL → 404 for GET, PATCH and DELETE.
    - `test_student_and_guardian_are_fixed_after_create`: PATCH `{"student": s2.id, "guardian": g2.id, "relation": "grandparent"}` → 200; student and guardian unchanged; one `guardian_link.updated` with `changes == {"relation": ["mother", "grandparent"]}`.
    - `test_ticking_pays_fees_moves_the_payer`: link A payer, link B not; PATCH B `{"pays_fees": true}` → A false, B true; `guardian_link.updated` on A `{"pays_fees": [True, False]}` and on B `{"pays_fees": [False, True]}`.
    - `test_creating_a_payer_link_moves_the_payer`: the same through POST.
    - `test_moving_the_payer_locks_the_student_row`: `CaptureQueriesContext` → some query has `"FOR UPDATE"` and `"students_student"`.
    - `test_links_list_payer_first_then_guardian_name`: for `?student=s`: "Daw Aye" (no), "U Zaw" (payer), "Daw Khin" (no) → `[r["guardian_detail"]["full_name"] for r in results] == ["U Zaw", "Daw Aye", "Daw Khin"]`; `?guardian=` filters too; `?student=x` → `400 {"student": ["Enter a whole number."]}`.
    - `test_other_students_lists_the_siblings`: g linked to s1 ("Aung Myat") and s2 ("Su Myat Noe") → s1's link has `other_students == [{"id": s2.id, "full_name": "Su Myat Noe", "name_my": ""}]`. A link row of `school=other_school` on g (created directly) isn't listed in `other_students`. Query cost: with `CaptureQueriesContext`, `GET {LINKS}?student=` for a student with 1 guardian and for a student with 5 guardians (each also linked to 2 other students) run the same number of queries.
    - `test_a_link_may_be_added_to_an_inactive_student`: → 201.
    - `test_relation_must_be_one_of_the_four`: `"uncle"` → 400 with `"relation" in r.data`.
    - `test_unlinking_deletes_the_link_keeps_the_guardian_and_audits`: DELETE → 204; the guardian exists; one `guardian_link.deleted`.
- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_guardians "$PY" -m pytest tests/test_guardians_api.py tests/test_guardian_links_api.py -q -W error`. Expected: 404s / ImportErrors.
- [ ] **Step 3: Implement** the serializers, services, viewsets and the two URL registrations.
- [ ] **Step 4: Run the tests and all checks** (Global Constraints, backend). Expected: all pass, including `tests/test_models.py`'s spectacular run.
- [ ] **Step 5: Commit.**

```bash
git add backend/apps/students/serializers.py backend/apps/students/services.py backend/apps/students/api.py \
  backend/config/urls.py backend/tests/test_guardians_api.py backend/tests/test_guardian_links_api.py
git commit -m "admin: guardian and guardian link API with fee payer moves and parent login links" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Read helpers, demo guardians and team guide §7b

**Files:**
- Create: `backend/apps/accounts/management/commands/_demo_guardians.py`
- Modify: `backend/apps/students/selectors.py`, `backend/apps/accounts/management/commands/seed_demo.py`, `backend/apps/accounts/management/commands/seed_bulk.py` (ruling 7), `docs/team-guide.md` (new §7b), `backend/tests/test_seed_demo.py`, `backend/tests/test_seed_bulk.py` (ruling 6)
- Test: `backend/tests/test_guardian_selectors.py`

**Interfaces:**
- Consumes: Task 1's models and factories; `teacher_can_see_student`; `Role`; `make_year`, `make_grade`, `make_section`, `make_subject`, `add_curriculum`, `assign`, `make_student`, `enrol`.
- Produces, `apps/students/selectors.py`. Every helper filters by school (the link's, the guardian's and the student's) and never raises for "nothing found":
  - `@dataclass(frozen=True) class GuardianContact: guardian_id: int; full_name: str; name_my: str; relation: str; phone: str; email: str`
  - `children_for_parent(user) -> QuerySet[Student]`: empty unless `user.role == Role.PARENT` and `user.guardian_record` exists with `school_id == user.school_id`; else that guardian's linked students of the same school, by `full_name`, `admission_no`. **Includes inactive students (`Student.is_active=False`) and students who left (an enrolment `end_date`)**. The spec: "each `Student` carries `is_active`, so callers can filter" (controller ruling I-4).
  - `parent_can_see_student(user, student) -> bool`: `children_for_parent(user).filter(pk=student.pk).exists()`
  - `guardian_for_user(user) -> Guardian | None`: role `parent` and same school (ruling 5)
  - `guardians_for(student) -> QuerySet[Guardian]`: the student's guardians, each annotated with **this link's** `relation`, `pays_fees`, `teachers_may_contact`; order payer first, then `full_name`, `phone`. Docstring: "Contains phone numbers: office staff only. Never use it in a teacher's view; use `guardian_contacts`."
  - `fee_payer(student) -> Guardian | None`
  - `guardian_contacts(student, for_user) -> list[GuardianContact]`: in `guardians_for` order. It reads `getattr(for_user, "school_id", None)` and `getattr(for_user, "role", None)`, so an `AnonymousUser` gets `[]` instead of an `AttributeError` (pre-flight M-10). A school that differs from `student.school_id` (or is None) → `[]`. Role `school_admin` or `finance` → every guardian. Role `faculty` with `teacher_can_see_student(for_user, student)` → only links with `teachers_may_contact=True`. Anyone else → `[]`.
  - `siblings(student) -> QuerySet[Student]`: other students of the same school sharing at least one guardian, each once, by `full_name`, `admission_no`; the student left out; inactive students (`is_active=False`) and students who left are included (ruling I-4).
- Produces, `_demo_guardians.py`: `seed_guardians(demo, north, parent_users: list[User]) -> None`. `parent_users[0]` is `parent1`, `[1]` is `parent2`. Data exactly as the spec's demo table, with rulings 13 and 14. Students are looked up by admission number. It is idempotent. Guardians are matched by `(school, phone)`: the oldest match (`Guardian.objects.filter(school=…, phone=…).order_by("pk").first()`) is updated, else one is created. Phone isn't unique (a household may share one), so **not** `update_or_create`, which raises `MultipleObjectsReturned` once two rows share a seeded phone (pre-flight I-3). Links are matched by `(student, guardian)`. Before setting a seeded value it releases it: another guardian holding `parent1` / `parent2` loses its `user`; for each seeded payer link, the student's other payer links are unticked first. Rows an admin added are kept. No audit entries. Module docstring like `_demo_academics`'s, and the Burmese names marked `# Burmese: native review pending`.
- Produces, `seed_demo.py`: `from ._demo_guardians import seed_guardians`; inside the existing academic `transaction.atomic()` block, right after `seed_academics(...)`: `seed_guardians(demo, north, [users["parent1@demo.zeeqwat.test"], users["parent2@demo.zeeqwat.test"]])`; the account line `("parent@e2e.zeeqwat.test", "E2E Parent", Role.PARENT, e2e)` after `student@e2e`. The comment "25 PBKDF2 hashes would make every run (and test) slow" becomes "one hash per account would make every run (and test) slow", so it doesn't go stale (pre-flight M-16).

- [ ] **Step 1: Write the failing helper tests** in `tests/test_guardian_selectors.py`. Fixture `world(school, other_school, make_user)`: current year, KG A (class teacher `ct`), KG B; subject Myanmar assigned in KG A to `t1`; `t4` teaches only in KG B; students `aung` ("Aung Myat", KG A), `su` ("Su Myat Noe", KG B), and `left` ("Kaung Khant", KG A), who **left and is inactive**: `Student.is_active=False` and an enrolment `end_date` set (that is what "inactive" means in these tests); an unlinked `may` ("May Thu", KG A); guardians `tun` ("U Tun Tun", "ဦးထွန်းထွန်း", `09000000001`, `tun.tun@demo.test`, father, payer, contact ticked) and `khin` ("Daw Khin Myat", no `name_my`, `09000000002`, no email, mother, not payer, unticked), both linked the same way to `aung`, `su` and `left`; parent user `p1` on `tun`. Controller ruling I-4: parent and sibling helpers **include** inactive students and students who left.
  - `test_children_for_parent_and_parent_can_see_student`: `list(children_for_parent(p1)) == [aung, left, su]` (by name: Aung Myat, Kaung Khant, Su Myat Noe; `left` is included although `is_active=False` and they left); `parent_can_see_student(p1, aung)` and `parent_can_see_student(p1, left)` are True; `parent_can_see_student(p1, may)` is False.
  - `test_parent_helpers_need_a_parent_role_and_a_guardian_record`: `p1.role = Role.FACULTY; p1.save()` → `children_for_parent(p1)` empty, `guardian_for_user(p1) is None`, `parent_can_see_student(p1, aung)` False. A parent with no guardian record → empty, None, False.
  - `test_parent_helpers_never_cross_schools`: a guardian of `other_school` whose `user` is a parent of `school` (set directly) → `children_for_parent` empty, `guardian_for_user` None, `parent_can_see_student(user, other_student)` False.
  - `test_guardians_for_orders_payer_first_and_carries_this_link`: `[g.full_name for g in guardians_for(aung)] == ["U Tun Tun", "Daw Khin Myat"]`; `(g.relation, g.pays_fees, g.teachers_may_contact)` of the first is `("father", True, True)`. A third student where `tun` isn't the payer → that row has `pays_fees is False`.
  - `test_fee_payer`: `fee_payer(aung) == tun`; a student whose guardians all have `pays_fees=False` → None; a student with no guardians → None.
  - `test_siblings_each_once_without_the_student` (with `world`): `aung` shares `tun` and `khin` with `su` and with `left`; add `zin` ("Zin Mar", `is_active=False`), linked only to `khin`; `may` is unrelated → `list(siblings(aung)) == [left, su, zin]` (by name: Kaung Khant, Su Myat Noe, Zin Mar). Each appears once although `su` and `left` share two guardians, the inactive `left` and `zin` are included, and `aung` is left out.
  - `test_guardian_contacts_matrix`, parametrized. `TUN = GuardianContact(tun.id, "U Tun Tun", "ဦးထွန်းထွန်း", "father", "09000000001", "tun.tun@demo.test")`, `KHIN = GuardianContact(khin.id, "Daw Khin Myat", "", "mother", "09000000002", "")`:
    - school admin → `[TUN, KHIN]`; finance → `[TUN, KHIN]`
    - `t1` (teaches Myanmar in KG A) → `[TUN]`; `ct` (class teacher only) → `[TUN]`
    - `guardian_contacts(left, t1)` (a student who left, with the same links) → `[TUN]`
    - `t4` (doesn't teach `aung`) → `[]`
    - `aung`'s student login → `[]`; `p1` (parent of the same child) → `[]`; super admin (no school) → `[]`; another school's admin → `[]`; another school's teacher → `[]`; `AnonymousUser()` → `[]` (no exception)
  - `test_guardian_contact_is_frozen`: assigning `contact.phone = "x"` raises `dataclasses.FrozenInstanceError`.
  - `test_helpers_ignore_rows_of_another_school`: a `GuardianLink` with `school=other_school` pointing at `aung` (created directly) isn't returned by `guardians_for`, `fee_payer`, `siblings` or `guardian_contacts`.
- [ ] **Step 2: Run them to verify they fail.** `POSTGRES_DB=zeeqwat_guardians2 "$PY" -m pytest tests/test_guardian_selectors.py -q -W error`. Expected: ImportError.
- [ ] **Step 3: Implement the helpers.** For `guardians_for`, annotate from the same link row that the filter uses: `filter(links__student=student, links__school=student.school)` followed by `annotate(relation=F("links__relation"), …)` reuses that join. The third-student assert pins this.
- [ ] **Step 4: Run them to verify they pass.** Same command. Expected: PASS.
- [ ] **Step 5: Write the failing seed tests** in `tests/test_seed_demo.py`, and update the existing counts (ruling 6):
  - `test_seed_demo_is_idempotent`: `User.objects.count() == 26`; also `(Guardian.objects.count(), GuardianLink.objects.count()) == (20, 23)` after two runs.
  - `test_seed_demo_prints_the_summary`: `"Seeded 26 demo accounts in 3 schools."`
  - `test_seed_demo_e2e_school_accounts_and_current_year`: the roles dict also has `"parent@e2e.zeeqwat.test": (Role.PARENT, "E2E Parent")`.
  - New `test_seed_demo_links_guardians`:
    - counts by school: demo `(19, 22)`, north `(1, 1)`, e2e `(0, 0)`
    - `[s.full_name for s in children_for_parent(parent1)] == ["Aung Myat", "Su Myat Noe"]`; `parent2` → `["Htet Arkar"]`
    - `fee_payer(<DPS-0020>) is None`; `fee_payer(<DPS-0015>).full_name == "Daw Aye Aye"`
    - `sum(fee_payer(s) is not None for s in demo students) == 19`; no student has two payer links
    - `[s.admission_no for s in siblings(<DPS-0001>)] == ["DPS-0002"]`; `siblings(<DPS-0013>)` → `["DPS-0014"]`
    - `[c.full_name for c in guardian_contacts(<DPS-0001>, teacher1)] == ["U Tun Tun"]`; `guardian_contacts(<DPS-0001>, teacher4) == []`
    - U Tun Tun: phone `09000000001`, email `tun.tun@demo.zeeqwat.test`, `name_my "ဦးထွန်းထွန်း"`; U Htay Aung's phone `09000000019`
  - New `test_seed_demo_reclaims_the_parent_login_and_the_payer`: after a seed, unlink U Tun Tun's login and link `parent1` to a hand-added guardian; untick U Tun Tun on DPS-0001 and make a hand link the payer; scramble the passwords. Re-seed → the hand guardian has `user is None` and still exists; U Tun Tun has `parent1`; `fee_payer(DPS-0001)` is U Tun Tun; the hand link still exists with `pays_fees False`; `_demo_users_can_sign_in()`.
  - New `test_seed_demo_survives_a_shared_seeded_phone` (pre-flight I-3): after a seed, add a hand guardian in the demo school with phone `09000000001` (U Tun Tun's), and edit Daw Wah Wah's phone to `09000000002` (Daw Khin Myat's). Re-seed → no error, and:
    - U Tun Tun (the older row with `09000000001`) keeps `parent1` and his two links; the hand guardian still exists, with no login and no links.
    - Daw Khin Myat (older than the edited Daw Wah Wah) is the row matched for `09000000002`.
    - No row has `09000000006` any more, so a fresh "Daw Wah Wah" is created and linked to Khin Lay. The edited row keeps its own link, as an admin's row.
    - Demo counts: `(Guardian, GuardianLink) == (21, 23)`; no student has two payer links.
  - `tests/test_seed_bulk.py`: the three `== 25` become `== 26`. New `test_seed_bulk_remove_drops_guardian_links_of_bulk_students`: link a guardian to one `BULK-` student, then `_bulk("--remove")` → no error, the student and the link are gone, the guardian remains.
- [ ] **Step 6: Run them to verify they fail**, then **implement** `_demo_guardians.py`, the three `seed_demo.py` lines and the `seed_bulk.py` line. Run `POSTGRES_DB=zeeqwat_guardians2 "$PY" -m pytest tests/test_seed_demo.py tests/test_seed_bulk.py -q -W error`. Expected: PASS.
- [ ] **Step 7: Write team guide §7b** "Guardians: use the helpers", after §7a and before "## 8. Tests":
  - the rule: query the guardian tables only through these helpers; never use `guardians_for` (or `fee_payer`'s phone) in a teacher's view
  - the helper table from the spec (with ruling 5's role note on `guardian_for_user`)
  - the phone rule table (who gets what from `guardian_contacts`; email follows phone; unticked guardians are invisible to teachers)
  - examples: Parents `get_object_or_404`-style 404 with `parent_can_see_student`; Finance `fee_payer(student)` may be `None`; Faculty `guardian_contacts(student, request.user)`
  - the phone format: `normalize_mm_phone` in `apps/students/phone.py` (Finance may reuse it for `payer_phone`), always saved as `09…`
  - siblings are derived (no table); a parent login whose role changed gets nothing
- [ ] **Step 8: Run all checks** (Global Constraints, backend, with `zeeqwat_guardians2`). Expected: all pass.
- [ ] **Step 9: Commit.**

```bash
git add backend/apps/students/selectors.py backend/apps/accounts/management/commands/_demo_guardians.py \
  backend/apps/accounts/management/commands/seed_demo.py backend/apps/accounts/management/commands/seed_bulk.py \
  backend/tests/test_guardian_selectors.py backend/tests/test_seed_demo.py backend/tests/test_seed_bulk.py \
  docs/team-guide.md
git commit -m "admin: guardian read helpers with the phone rule, demo guardians, team guide 7b" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

# Frontend track

### Task 4: Foundation: types, phone rule, schemas, services, every string, audit labels, nav

**Files:**
- Create: `frontend/lib/mm-phone.ts`, `frontend/types/guardians.ts`, `frontend/lib/guardian-form.ts`, `frontend/services/guardians.ts`, `frontend/app/admin/students/guardian-text.ts`
- Modify: `frontend/messages/en.json`, `frontend/messages/my.json`, `frontend/lib/audit-format.ts`, `frontend/lib/audit-format.test.ts`, `frontend/lib/admin-nav.ts`, `frontend/lib/admin-nav.test.ts` (a new `it` only), `docs/i18n.md`
- Test: `frontend/lib/mm-phone.test.ts`, `frontend/lib/guardian-form.test.ts`, `frontend/services/guardians.test.ts`

**Interfaces:**
- Consumes: `apiFetch`, `ApiError`, `ensureCsrf`, `getCookie` (`lib/api.ts`); `STUDENTS_KEY` (`services/students.ts`); `listQueryString`, `academicMessageKey` (`lib/academic-helpers.ts`); `useAcademicText` (`components/academics/form-errors.tsx`); `readPage` (`hooks/use-url-filters.ts`); `FormErrors` from `lib/user-form.ts`; `PersonOption`, `Paginated` (`types/api.ts`).
- Produces, `lib/mm-phone.ts`: `normalizePhone(typed: string): string | null`. The same rule and comments as `app/parents/_lib/payment-rules.ts` (copied, not imported).
- Produces, `types/guardians.ts`:
  - `GuardianRelation = "mother" | "father" | "grandparent" | "guardian"`
  - `GuardianStudent { id: number; full_name: string; name_my: string; admission_no: string; is_active: boolean; relation: GuardianRelation; pays_fees: boolean; teachers_may_contact: boolean }`
  - `Guardian { id: number; full_name: string; name_my: string; phone: string; email: string; user: PersonOption | null; students: GuardianStudent[] }`
  - `GuardianDetail = Omit<Guardian, "students">`
  - `SiblingRef { id: number; full_name: string; name_my: string }`
  - `GuardianLink { id: number; student: number; guardian: number; relation: GuardianRelation; pays_fees: boolean; teachers_may_contact: boolean; guardian_detail: GuardianDetail; student_name: string; student_name_my: string; student_admission_no: string; other_students: SiblingRef[] }`
  - `GuardianInput { full_name: string; name_my: string; phone: string; email: string }`
  - `LinkFlags { relation: GuardianRelation; pays_fees: boolean; teachers_may_contact: boolean }`
  - `GuardianLinkCreate = LinkFlags & { student: number } & ({ guardian: number } | { new_guardian: GuardianInput })`
- Produces, `lib/guardian-form.ts`:
  - `RELATIONS = ["mother", "father", "grandparent", "guardian"] as const`
  - `guardianSchema`: `full_name` trimmed, required (`"required"`), max 150 (`"tooLong"`); `name_my` trimmed, max 150; `phone` trimmed, required with `min(1, { error: "required", abort: true })`, then `normalizePhone` must succeed (`"phoneInvalid"`), and the output is the normalized phone. Zod 4 keeps running checks after a failed `min(1)` unless `abort` is set, so an empty phone would otherwise give both `required` and `phoneInvalid` (pre-flight M-3); `email` trimmed and lowercased, `""` or a valid email (`"emailInvalid"`), max 254. Messages are keys under `admin.guardians.errors`.
  - `linkFlagsSchema = z.object({ relation: z.enum(RELATIONS, "relationRequired"), pays_fees: z.boolean(), teachers_may_contact: z.boolean() })`
  - `linkErrorToFieldErrors(err: ApiError): FormErrors`: `apiErrorToFieldErrors`, plus each `new_guardian.<field>` lifted to `fields[<field>]` (ruling 2)
  - `currentPayer(links: GuardianLink[], except?: number): GuardianLink | undefined`: the link with `pays_fees`, other than link `except`
  - `matchingPhone(guardians: Guardian[], phone: string): Guardian[]`: those whose `phone === phone`
  - `type GuardianFilters = { search: string; page: number }`; `readGuardianFilters(params: URLSearchParams): GuardianFilters`
- Produces, `services/guardians.ts`:
  - `GUARDIANS_KEY = [...STUDENTS_KEY, "guardians"] as const` (ruling 12)
  - `useGuardians(params: { search?: string; page?: number }, enabled = true)`: key `[...GUARDIANS_KEY, "list", qs]`, GET `/api/admin/guardians/${listQueryString(params)}` → `Paginated<Guardian>`, `placeholderData: keepPreviousData`
  - `useGuardian(id: number | null)`: `[...GUARDIANS_KEY, "detail", id]` → `Guardian`
  - `useGuardianLinks(params: { student?: number; guardian?: number }, enabled = true)`: `[...GUARDIANS_KEY, "links", qs]` → `Paginated<GuardianLink>`
  - `useGuardianAccountOptions(enabled: boolean)`: `[...GUARDIANS_KEY, "account-options"]` → `PersonOption[]`
  - mutations, each invalidating `GUARDIANS_KEY` on success and calling `ensureCsrf()` first when there's no `csrftoken` cookie: `useCreateGuardianLink()` (`GuardianLinkCreate` → `GuardianLink`, POST `/api/admin/guardian-links/`); `useUpdateGuardianLink()` (`{ id; data: Partial<LinkFlags> }`, PATCH); `useDeleteGuardianLink()` (`id`, DELETE); `useSaveGuardian()` (`{ id; data: GuardianInput }`, PATCH `/api/admin/guardians/<id>/` → `Guardian`); `useDeleteGuardian()` (`id`); `useLinkGuardianAccount()` (`{ id; user }` → `Guardian`); `useUnlinkGuardianAccount()` (`id` → `Guardian`)
- Produces, `app/admin/students/guardian-text.ts`: `useGuardianText(): (message: string) => string`. Order: `admin.guardians.errors.<message>` (a Zod key), then the exact-message map → the contract table's key (`errors.phoneInvalid` and `errors.chooseGuardian` for the two server messages whose text equals a Zod error, `messages.*` for the other five), then `useAcademicText()`.
- Produces, `lib/audit-format.ts`: the 8 actions after `"student.account_unlinked"`; `"guardian", "relation", "pays_fees", "teachers_may_contact"` after `"student"` in `AUDIT_FIELDS`. `audit-format.test.ts`'s exact `AUDIT_ACTIONS` list and the `arrayContaining` field list gain the same entries.
- Produces, `lib/admin-nav.ts`: the Students item gets `subPages: [{ key: "guardians", href: "/admin/students/guardians" }]`.
- Produces, strings (en + my). Keys under `admin.guardians.` unless they start with `nav.`, `audit.` or `admin.academics.`. Placement follows ruling 15 (mid-object, right after the students entries; `usedBy.guardianlink` right after `usedBy.enrollment`):

  | Key | English | Burmese |
  |---|---|---|
  | `nav.guardians` | Guardians | အုပ်ထိန်းသူများ |
  | `audit.actions.guardian.created` | Guardian created | အုပ်ထိန်းသူ ထည့်သွင်းခြင်း |
  | `audit.actions.guardian.updated` | Guardian updated | အုပ်ထိန်းသူ ပြင်ဆင်ခြင်း |
  | `audit.actions.guardian.deleted` | Guardian deleted | အုပ်ထိန်းသူ ဖျက်ခြင်း |
  | `audit.actions.guardian.account_linked` | Guardian account linked | အုပ်ထိန်းသူ အကောင့် ချိတ်ဆက်ခြင်း |
  | `audit.actions.guardian.account_unlinked` | Guardian account unlinked | အုပ်ထိန်းသူ အကောင့် ချိတ်ဆက်မှု ဖြုတ်ခြင်း |
  | `audit.actions.guardian_link.created` | Guardian linked to student | အုပ်ထိန်းသူကို ကျောင်းသားနှင့် ချိတ်ဆက်ခြင်း |
  | `audit.actions.guardian_link.updated` | Guardian link updated | အုပ်ထိန်းသူ ချိတ်ဆက်မှု ပြင်ဆင်ခြင်း |
  | `audit.actions.guardian_link.deleted` | Guardian unlinked from student | အုပ်ထိန်းသူကို ကျောင်းသားနှင့် ချိတ်ဆက်မှု ဖြုတ်ခြင်း |
  | `audit.fields.guardian` | Guardian | အုပ်ထိန်းသူ |
  | `audit.fields.relation` | Relation | တော်စပ်ပုံ |
  | `audit.fields.pays_fees` | Pays the fees | ကျောင်းစရိတ် ပေးသူ |
  | `audit.fields.teachers_may_contact` | Teachers may contact | ဆရာ/ဆရာမ ဆက်သွယ်နိုင် |
  | `admin.academics.usedBy.guardianlink` | guardian links ({count}) | အုပ်ထိန်းသူ ချိတ်ဆက်မှု ({count}) ခု |
  | `relation.mother` | Mother | မိခင် |
  | `relation.father` | Father | ဖခင် |
  | `relation.grandparent` | Grandparent | အဘိုး/အဘွား |
  | `relation.guardian` | Other guardian | အခြား အုပ်ထိန်းသူ |
  | `badges.payer` | Pays the fees | ကျောင်းစရိတ် ပေးသူ |
  | `badges.contact` | Teachers may contact | ဆရာ/ဆရာမ ဆက်သွယ်နိုင် |
  | `badges.hidden` | Hidden from teachers | ဆရာ/ဆရာမများထံ မပြပါ |
  | `badges.noPayer` | No fee payer | ကျောင်းစရိတ် ပေးသူ မရှိ |
  | `fields.full_name` | Name | အမည် |
  | `fields.name_my` | Name in Burmese | မြန်မာအမည် |
  | `fields.phone` | Phone | ဖုန်းနံပါတ် |
  | `fields.phoneHint` | Such as 09 123 456 789 | ဥပမာ 09 123 456 789 |
  | `fields.email` | Email | အီးမေးလ် |
  | `fields.relation` | Relation | တော်စပ်ပုံ |
  | `fields.chooseRelation` | Choose a relation | တော်စပ်ပုံ ရွေးပါ |
  | `fields.pays_fees` | Pays the fees | ကျောင်းစရိတ် ပေးသူ |
  | `fields.teachers_may_contact` | Teachers may contact | ဆရာ/ဆရာမ ဆက်သွယ်နိုင် |
  | `errors.required` | This field is required. | ဤအချက်ကို ထည့်ရန် လိုအပ်ပါသည်။ |
  | `errors.tooLong` | This is too long. | စာလုံးရေ များလွန်းပါသည်။ |
  | `errors.phoneInvalid` | Enter a Myanmar mobile number, such as 09 123 456 789. | မြန်မာ မိုဘိုင်းဖုန်းနံပါတ်ကို ထည့်ပါ၊ ဥပမာ 09 123 456 789။ |
  | `errors.emailInvalid` | Enter a valid email address. | မှန်ကန်သော အီးမေးလ်လိပ်စာကို ထည့်ပါ။ |
  | `errors.relationRequired` | Choose a relation. | တော်စပ်ပုံကို ရွေးပါ။ |
  | `errors.chooseGuardian` | Choose an existing guardian or enter a new one. | ရှိပြီးသား အုပ်ထိန်းသူကို ရွေးပါ သို့မဟုတ် အသစ်ထည့်ပါ။ |
  | `messages.alreadyLinked` | This guardian is already linked to this student. | ဤအုပ်ထိန်းသူကို ဤကျောင်းသားနှင့် ချိတ်ဆက်ပြီးသား ဖြစ်ပါသည်။ |
  | `messages.payerRace` | Another guardian was just made the fee payer. Reload and try again. | အခြား အုပ်ထိန်းသူတစ်ဦးကို ကျောင်းစရိတ် ပေးသူအဖြစ် ယခုလေးတင် သတ်မှတ်လိုက်ပါသည်။ ပြန်ဖွင့်ပြီး ထပ်မံကြိုးစားပါ။ |
  | `messages.accountTaken` | This account is already linked to another guardian. | ဤအကောင့်ကို အခြား အုပ်ထိန်းသူနှင့် ချိတ်ဆက်ပြီးသား ဖြစ်ပါသည်။ |
  | `messages.unlinkFirst` | Unlink the current account first. | လက်ရှိ အကောင့်နှင့် ချိတ်ဆက်မှုကို အရင် ဖြုတ်ပါ။ |
  | `messages.noAccount` | This guardian has no linked account. | ဤအုပ်ထိန်းသူတွင် ချိတ်ဆက်ထားသော အကောင့် မရှိပါ။ |
  | `section.title` | Guardians | အုပ်ထိန်းသူများ |
  | `section.add` | Add guardian | အုပ်ထိန်းသူ ထည့်မည် |
  | `section.empty` | No guardians yet. Add the parent or guardian who looks after this student. | အုပ်ထိန်းသူ မရှိသေးပါ။ ဤကျောင်းသားကို စောင့်ရှောက်သော မိဘ သို့မဟုတ် အုပ်ထိန်းသူကို ထည့်ပါ။ |
  | `section.loadError` | We couldn't load the guardians. | အုပ်ထိန်းသူများကို ဖွင့်၍ မရပါ။ |
  | `card.noLogin` | No login | အကောင့် မချိတ်ဆက်ရသေးပါ |
  | `card.login` | Login | အကောင့် |
  | `card.siblings` | Also guardian of: {names} | {names} ၏ အုပ်ထိန်းသူလည်း ဖြစ်ပါသည် |
  | `actions.label` | Actions for {name} | {name} အတွက် လုပ်ဆောင်ချက်များ |
  | `actions.editLink` | Edit link | ချိတ်ဆက်မှု ပြင်မည် |
  | `actions.editDetails` | Edit details | အချက်အလက် ပြင်မည် |
  | `actions.linkLogin` | Link login | အကောင့် ချိတ်ဆက်မည် |
  | `actions.unlinkLogin` | Unlink login | အကောင့် ချိတ်ဆက်မှု ဖြုတ်မည် |
  | `actions.unlink` | Unlink | ကျောင်းသားနှင့် ဖြုတ်မည် |
  | `unlinkLink.title` | Unlink {guardian} from {student}? | {guardian} ကို {student} နှင့် ချိတ်ဆက်မှု ဖြုတ်မည်လား။ |
  | `unlinkLink.description` | The guardian record is kept. You can link it again later. | အုပ်ထိန်းသူ မှတ်တမ်းကို ဖျက်မည် မဟုတ်ပါ။ နောက်မှ ပြန်ချိတ်ဆက်နိုင်ပါသည်။ |
  | `unlinkLink.payerWarning` | {student} will have no fee payer. | {student} တွင် ကျောင်းစရိတ် ပေးသူ မရှိတော့ပါ။ |
  | `unlinkLink.unlinking` | Unlinking… | ဖြုတ်နေသည်… |
  | `linkModal.addTitle` | Add a guardian for {student} | {student} အတွက် အုပ်ထိန်းသူ ထည့်ရန် |
  | `linkModal.editTitle` | Edit link: {guardian} | ချိတ်ဆက်မှု ပြင်ရန်- {guardian} |
  | `linkModal.modeLabel` | How to add the guardian | အုပ်ထိန်းသူ ထည့်ပုံ |
  | `linkModal.findExisting` | Find an existing guardian | ရှိပြီးသား အုပ်ထိန်းသူကို ရှာမည် |
  | `linkModal.addNew` | Add a new guardian | အုပ်ထိန်းသူ အသစ် ထည့်မည် |
  | `linkModal.searchLabel` | Search guardians | အုပ်ထိန်းသူ ရှာရန် |
  | `linkModal.searchPlaceholder` | Name, phone or email | အမည်၊ ဖုန်း သို့မဟုတ် အီးမေးလ် |
  | `linkModal.searchHint` | Type a name or phone number to find a guardian, for example a brother's or sister's parent. | အုပ်ထိန်းသူကို ရှာရန် အမည် သို့မဟုတ် ဖုန်းနံပါတ်ကို ရိုက်ထည့်ပါ (ဥပမာ မောင်နှမ၏ မိဘ)။ |
  | `linkModal.noResults` | No guardian matches. Add a new guardian instead. | ကိုက်ညီသော အုပ်ထိန်းသူ မရှိပါ။ အုပ်ထိန်းသူ အသစ် ထည့်ပါ။ |
  | `linkModal.children` | Children: {names} | ကလေးများ- {names} |
  | `linkModal.noChildren` | No students linked | ချိတ်ဆက်ထားသော ကျောင်းသား မရှိပါ |
  | `linkModal.alreadyLinked` | Already linked | ချိတ်ဆက်ပြီးသား |
  | `linkModal.chosen` | Chosen: {name} | ရွေးထားသည်- {name} |
  | `linkModal.change` | Choose another | အခြားတစ်ဦး ရွေးမည် |
  | `linkModal.duplicateHint` | Already recorded: {matches}. Link this guardian instead? | မှတ်တမ်းတွင် ရှိပြီးသား- {matches}။ ဤအုပ်ထိန်းသူကို ချိတ်ဆက်မည်လား။ |
  | `linkModal.useMatch` | Link {name} | {name} ကို ချိတ်ဆက်မည် |
  | `linkModal.payerReplaces` | Replaces {name} as the fee payer. | {name} အစား ကျောင်းစရိတ် ပေးသူ ဖြစ်လာပါမည်။ |
  | `linkModal.contactHint` | The student's teachers will see this guardian's name, phone and email. | ကျောင်းသား၏ ဆရာ/ဆရာမများသည် ဤအုပ်ထိန်းသူ၏ အမည်၊ ဖုန်းနံပါတ်နှင့် အီးမေးလ်ကို မြင်ရပါမည်။ |
  | `linkModal.adding` | Adding… | ထည့်နေသည်… |
  | `form.editTitle` | Edit {name} | {name} ကို ပြင်ရန် |
  | `account.title` | Link a parent login | မိဘအကောင့် ချိတ်ဆက်ရန် |
  | `account.description` | Choose the parent login that belongs to {name}. | {name} ၏ မိဘအကောင့်ကို ရွေးပါ။ |
  | `account.account` | Parent account | မိဘအကောင့် |
  | `account.none` | No unlinked parent accounts. Create one in Users | ချိတ်ဆက်ရန် မိဘအကောင့် မရှိပါ။ အသုံးပြုသူများ စာမျက်နှာတွင် အကောင့် ထည့်ပါ |
  | `account.loadError` | We couldn't load the parent accounts. | မိဘအကောင့်များကို ဖွင့်၍ မရပါ။ |
  | `list.subtitle` | Everyone recorded as a student's parent or guardian. Add guardians from a student's record. | ကျောင်းသား၏ မိဘ သို့မဟုတ် အုပ်ထိန်းသူအဖြစ် မှတ်တမ်းတင်ထားသူ အားလုံး။ အုပ်ထိန်းသူကို ကျောင်းသားမှတ်တမ်းမှ ထည့်ပါ။ |
  | `list.searchLabel` | Search guardians | အုပ်ထိန်းသူ ရှာရန် |
  | `list.caption` | Guardians, by name | အုပ်ထိန်းသူများ (အမည်အလိုက်) |
  | `list.columns.name` | Name | အမည် |
  | `list.columns.phone` | Phone | ဖုန်းနံပါတ် |
  | `list.columns.children` | Children | ကလေးများ |
  | `list.columns.login` | Login | အကောင့် |
  | `list.empty.title` | No guardians yet | အုပ်ထိန်းသူ မရှိသေးပါ |
  | `list.empty.description` | Open a student and add their parent or guardian. | ကျောင်းသားတစ်ဦးကို ဖွင့်ပြီး ၎င်း၏ မိဘ သို့မဟုတ် အုပ်ထိန်းသူကို ထည့်ပါ။ |
  | `list.emptySearch` | No guardian matches your search. | ရှာဖွေမှုနှင့် ကိုက်ညီသော အုပ်ထိန်းသူ မရှိပါ။ |
  | `list.forbidden.title` | You don't have access to guardians | အုပ်ထိန်းသူ မှတ်တမ်းများကို ဝင်ရောက်ခွင့် မရှိပါ |
  | `list.forbidden.description` | Only school admins can see this page. | ကျောင်းစီမံခန့်ခွဲသူများသာ ဤစာမျက်နှာကို ကြည့်ရှုနိုင်ပါသည်။ |
  | `list.loadError.title` | We couldn't load the guardians | အုပ်ထိန်းသူများကို ဖွင့်၍ မရပါ |
  | `list.loadError.description` | Check your connection and try again. | အင်တာနက် ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။ |
  | `detail.students` | Linked students | ချိတ်ဆက်ထားသော ကျောင်းသားများ |
  | `detail.noStudents` | No students are linked to this guardian. | ဤအုပ်ထိန်းသူနှင့် ချိတ်ဆက်ထားသော ကျောင်းသား မရှိပါ။ |
  | `detail.deleteHint` | Unlink every student first | ကျောင်းသားအားလုံးနှင့် ချိတ်ဆက်မှုကို အရင် ဖြုတ်ပါ |
  | `detail.deleteTitle` | Delete {name}? | {name} ကို ဖျက်မည်လား။ |
  | `detail.loadError` | We couldn't load this guardian. | ဤအုပ်ထိန်းသူကို ဖွင့်၍ မရပါ။ |

  Reused, not added: `common.*` (close, cancel, retry, loading, optional, status.inactive), `admin.academics.actions.{edit,delete,save,saving,label}`, `admin.academics.saveFailed`, `admin.students.link.{choose,goToUsers,linking}`, `admin.students.unlink.{title,description,unlinking}` (same wording for a parent login), `admin.students.table.admissionNo`.
- Produces, `docs/i18n.md`: a subsection "### Guardians (admin slice 5)" in "Please check" (ruling 10). It lists the new terms (Guardian အုပ်ထိန်းသူ, as the Parent entry already suggests; the four relations; Fee payer / Pays the fees ကျောင်းစရိတ် ပေးသူ, reusing `nav.fees` ကျောင်းစရိတ်; Teachers may contact ဆရာ/ဆရာမ ဆက်သွယ်နိုင်; Hidden from teachers ဆရာ/ဆရာမများထံ မပြပါ; Relation တော်စပ်ပုံ), then by key `actions.unlink` vs `actions.unlinkLogin`, `card.siblings`, `linkModal.duplicateHint`, `messages.payerRace`, and a note that the demo guardians' Burmese names (ဦးထွန်းထွန်း, ဒေါ်ခင်မြတ်, ဒေါ်မြမြ) need a native check.

- [ ] **Step 1: Write the failing tests.**

```ts
// lib/mm-phone.test.ts: the backend's cases (Task 1)
it.each([["09123456789", "09123456789"], ["09 123 456 789", "09123456789"], ["+959123456789", "09123456789"],
  ["+95 9 123-456-789", "09123456789"], ["၀၉၁၂၃၄၅၆၇၈၉", "09123456789"], ["091234567", "091234567"],
  [" 09‑1234‑5678 ", "0912345678"]])("accepts %s", (typed, saved) => expect(normalizePhone(typed)).toBe(saved));
it.each(["", "0912345", "091234567890", "01 234 567", "+9501234567", "09abc456789", "9123456789",
  "０９１２３４５６７８９", "09١٢٣٤٥٦٧٨٩"])(  // fullwidth and Arabic-Indic: the same list as the backend (I-1)
  "refuses %s", (typed) => expect(normalizePhone(typed)).toBeNull());

// lib/guardian-form.test.ts
expect(guardianSchema.parse({ full_name: " Daw Mya Mya ", name_my: "", phone: "+95 9 123-456-789", email: " Mya@Example.COM " }))
  .toEqual({ full_name: "Daw Mya Mya", name_my: "", phone: "09123456789", email: "mya@example.com" });
const issues = (v: object) => guardianSchema.safeParse(v).error?.issues.map((i) => [i.path[0], i.message]);
expect(issues({ full_name: "", name_my: "", phone: "01 234 567", email: "nope" }))
  .toEqual([["full_name", "required"], ["phone", "phoneInvalid"], ["email", "emailInvalid"]]);
expect(issues({ full_name: "A", name_my: "", phone: "", email: "" })).toEqual([["phone", "required"]]);
expect(linkFlagsSchema.safeParse({ relation: "", pays_fees: true, teachers_may_contact: false }).error?.issues[0].message)
  .toBe("relationRequired");
const nested = new ApiError(400, { new_guardian: { phone: ["Enter a Myanmar mobile number, such as 09 123 456 789."] }, relation: ["x"] });
expect(linkErrorToFieldErrors(nested)).toEqual({ fields: { phone: "Enter a Myanmar mobile number, such as 09 123 456 789.", relation: "x" } });
expect(linkErrorToFieldErrors(new ApiError(400, { detail: "Another guardian was just made the fee payer. Reload and try again." })).form)
  .toBe("Another guardian was just made the fee payer. Reload and try again.");
expect(currentPayer([link(1, false), link(2, true)])?.id).toBe(2);
expect(currentPayer([link(2, true)], 2)).toBeUndefined();
expect(matchingPhone([guardian(1, "09123456789"), guardian(2, "091234567890")], "09123456789").map((g) => g.id)).toEqual([1]);
expect(readGuardianFilters(new URLSearchParams("search=mya&page=3"))).toEqual({ search: "mya", page: 3 });
expect(readGuardianFilters(new URLSearchParams("page=x"))).toEqual({ search: "", page: 1 });
```

  - `services/guardians.test.ts` (real `QueryClient`, mocked `fetch`, `document.cookie = "csrftoken=t"`):
    - `reads guardians and links with their filters`: `useGuardians({ search: "09 123", page: 2 })` fetches `/api/admin/guardians/` with `searchParams` `search=09 123` and `page=2` (assert through `new URL(url, "http://x").searchParams`, not the encoded string); `useGuardianLinks({ student: 31 })` fetches `/api/admin/guardian-links/?student=31`.
    - `creating a link posts the body and refreshes every guardian query`: `useCreateGuardianLink().mutateAsync({ student: 31, new_guardian: {...}, relation: "father", pays_fees: true, teachers_may_contact: false })` → POST `/api/admin/guardian-links/` with exactly that JSON; afterwards the cached `useGuardians` query refetches.
  - `lib/admin-nav.test.ts`, a new `it("files the guardian list under Students", ...)`, placed right after "files the audit log under Users" (away from the "marks … as built" test that Faculty and Settings rename): `ADMIN_NAV.find((i) => i.key === "students")!.subPages` equals `[{ key: "guardians", href: "/admin/students/guardians" }]`; with `const labels: Record<string, string> = messages.nav` (the file's existing `messages` import; a JSON type indexed by `string` fails `tsc`, pre-flight M-2), `breadcrumbFor("/admin/students/guardians", ADMIN_NAV, "Admin", (k) => labels[k])` → `["Admin", "Students", "Guardians"]`; `activeNavHref(ADMIN_NAV, "/admin/students/guardians")` → `"/admin/students"`.
  - `lib/audit-format.test.ts`: the exact list gains the 8 actions after `"student.account_unlinked"`; the field list gains the 4 fields. The existing label loops then check every new label exists in both languages.
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run lib/mm-phone.test.ts lib/guardian-form.test.ts services/guardians.test.ts lib/admin-nav.test.ts lib/audit-format.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `mm-phone.ts`, `types/guardians.ts`, `guardian-form.ts`, `services/guardians.ts`, `guardian-text.ts`, the audit-format and nav changes.
- [ ] **Step 4: Add every string** in the table to both message files, and the `docs/i18n.md` subsection. Run `npx vitest run lib/messages-parity.test.ts lib/audit-format.test.ts`. Expected: PASS.
- [ ] **Step 5: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 6: Commit.**

```bash
git add frontend/lib/mm-phone.ts frontend/lib/mm-phone.test.ts frontend/types/guardians.ts \
  frontend/lib/guardian-form.ts frontend/lib/guardian-form.test.ts frontend/services/guardians.ts \
  frontend/services/guardians.test.ts frontend/app/admin/students/guardian-text.ts \
  frontend/lib/audit-format.ts frontend/lib/audit-format.test.ts frontend/lib/admin-nav.ts frontend/lib/admin-nav.test.ts \
  frontend/messages/en.json frontend/messages/my.json docs/i18n.md
git commit -m "admin: guardians foundation (types, phone rule, schemas, services, strings, audit labels, nav)" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Student dialog: Guardians section and its dialogs

**Files:**
- Create: `frontend/app/admin/students/GuardiansSection.tsx`, `frontend/app/admin/students/GuardianLinkModal.tsx`, `frontend/app/admin/students/GuardianFormModal.tsx`, `frontend/app/admin/students/LinkGuardianAccountModal.tsx`
- Modify: `frontend/app/admin/students/StudentDetailModal.tsx` (one line: `<GuardiansSection student={student} />` after the actions group in `StudentDetails`), `frontend/app/admin/students/page.test.tsx` (its `stubApi(data, write)` answers `GET /api/admin/guardian-links/?student=…` with an empty page, plus the Review Focus 4 test)
- Test: `frontend/app/admin/students/GuardiansSection.test.tsx`, `frontend/app/admin/students/GuardianLinkModal.test.tsx`, `frontend/app/admin/students/guardian-dialogs.test.tsx`

**Interfaces:**
- Consumes: Task 4's types, hooks, `guardianSchema`, `linkFlagsSchema`, `RELATIONS`, `linkErrorToFieldErrors`, `currentPayer`, `matchingPhone`, `normalizePhone`, `useGuardianText`; `Modal`, `FormInput`, `ToneBadge`, `SearchBar`, `EmptyState`, `Loading`, `FormAlert`, `placeServerErrors`, `nativeSelectClassName`, `localName`; `Student` (`types/api.ts`).
- Produces:
  - `GuardiansSection({ student }: { student: Student })`
  - `GuardianLinkModal({ open, onOpenChange, student, links, link }: { open: boolean; onOpenChange: (open: boolean) => void; student: Pick<Student, "id" | "full_name" | "name_my">; links: GuardianLink[]; link?: GuardianLink })`: create mode without `link`, edit mode with it
  - `GuardianFormModal({ open, onOpenChange, guardian }: { open; onOpenChange; guardian: GuardianDetail })`: Edit details, PATCH via `useSaveGuardian`
  - `LinkGuardianAccountModal({ open, onOpenChange, guardian }: { open; onOpenChange; guardian: Pick<GuardianDetail, "id" | "full_name"> })` and `UnlinkGuardianAccountModal({ open, onOpenChange, guardianId, guardianName, email }: { open; onOpenChange; guardianId: number; guardianName: string; email: string })`. `email` is captured when the dialog opens, as `StudentDetailModal` keeps `unlinkEmail`. Task 6 reuses all three.

- [ ] **Step 1: Write the failing tests.** Harness of `app/admin/students/page.test.tsx` (real `QueryClient`, `fetch` mocked by path, `NextIntlClientProvider` with en or my). Fixtures: student `{ id: 31, full_name: "Aung Myat", name_my: "အောင်မြတ်", … }`; links `tun` (`guardian_detail` "U Tun Tun" / "ဦးထွန်းထွန်း", phone `09000000001`, user `{ id: 7, full_name: "U Tun Tun", email: "parent1@demo.zeeqwat.test" }`, father, payer, contact, `other_students: [{ id: 32, full_name: "Su Myat Noe", name_my: "စုမြတ်နိုး" }]`) and `khin` ("Daw Khin Myat", mother, not payer, not contact, no user).
  - `GuardiansSection.test.tsx`:
    - `shows each guardian with relation, phone, badges, login and siblings`: card 1 has "U Tun Tun", "Father", a link `href="tel:09000000001"`, "Pays the fees", "Teachers may contact", "parent1@demo.zeeqwat.test", "Also guardian of: Su Myat Noe"; card 2 has "Daw Khin Myat", "Mother", "Hidden from teachers", "No login", no "Pays the fees".
    - `uses Burmese names in Burmese`: locale `my` → "ဦးထွန်းထွန်း" and "စုမြတ်နိုး ၏ အုပ်ထိန်းသူလည်း ဖြစ်ပါသည်"; Daw Khin Myat (no `name_my`) stays in English.
    - `warns when no guardian pays the fees`: both links `pays_fees: false` → a "No fee payer" badge; with no links → no badge, and the empty text "No guardians yet. Add the parent or guardian who looks after this student."
    - `offers a retry when the guardians can't be loaded`: 500 → "We couldn't load the guardians." and "Try again" refetches.
    - `unlinking the fee payer warns and sends a delete`: "Unlink" on card 1 → the dialog shows "Unlink U Tun Tun from Aung Myat?" and "Aung Myat will have no fee payer."; confirm → `DELETE /api/admin/guardian-links/<tun.id>/`, and the links refetch. On card 2 the warning isn't shown.
    - `shows Link login or Unlink login by the guardian's login`: card 1 has "Unlink login", card 2 "Link login".
  - `GuardianLinkModal.test.tsx`:
    - `opens on search and shows each result's phone and children`: typing "Mya" fetches `/api/admin/guardians/?search=Mya` (after the SearchBar delay; use fake timers); a result shows "Daw Mya Mya", "09123456789", "Children: Htet Arkar". A guardian whose `students` include id 31 shows "Already linked" and can't be chosen.
    - `links an existing guardian`: choose "Daw Mya Mya", relation "Mother" → POST body `{ student: 31, guardian: 5, relation: "mother", pays_fees: true, teachers_may_contact: false }` (no links yet, so payer is pre-ticked and contact is not).
    - `does not pre-tick the payer when someone pays, and names who is replaced`: `links = [tun]` → "Pays the fees" unchecked; ticking it shows "Replaces U Tun Tun as the fee payer."
    - `edit mode shows the payer hint only for another guardian`: edit `khin` with `links = [tun, khin]`, tick payer → "Replaces U Tun Tun as the fee payer."; edit `tun` → no hint. Save → PATCH `/api/admin/guardian-links/<id>/` with `{ relation, pays_fees, teachers_may_contact }` only.
    - `adds a new guardian with a normalized phone`: "Add a new guardian", fill Name "U Kyaw Soe", Phone "+95 9 123-456-789", relation "Father" → POST with `new_guardian: { full_name: "U Kyaw Soe", name_my: "", phone: "09123456789", email: "" }`.
    - `hints at a guardian already recorded with this phone`: typing a valid phone fetches `?search=09123456789`; a result with exactly that phone (children "Htet Arkar") shows "Already recorded: Daw Mya Mya (Htet Arkar). Link this guardian instead?". "Link Daw Mya Mya" switches to search mode with her chosen. A result `091234567890` (prefix only) doesn't trigger the hint. A match already linked to student 31 (a household-shared phone: U Tun Tun) is listed with "Already linked" and has no "Link U Tun Tun" button; when it is the only match, the hint still shows, so the admin knows the phone is shared (pre-flight I-6).
    - `shows the contact hint`: "The student's teachers will see this guardian's name, phone and email." is under "Teachers may contact".
    - `puts the server's phone error on the phone field`: the POST answers `400 { new_guardian: { phone: ["Enter a Myanmar mobile number, such as 09 123 456 789."] } }` → that text under Phone (locale `my`: the Burmese `errors.phoneInvalid`); the dialog stays open.
    - `shows the payer race in the current language`: `400 { detail: "Another guardian was just made the fee payer. Reload and try again." }` → the Burmese `messages.payerRace` in a `role="alert"`.
    - `falls back to a generic message when the save fails without a usable answer`: the POST rejects with a network `TypeError`, then (second try) answers 500 with an HTML body → each time "We couldn't save this. Check your connection and try again." (`admin.academics.saveFailed`) in the alert; the dialog stays open (pre-flight M-9).
    - `asks to keep typing when there are more results than shown`: the search answers `count: 45` with 20 results → a hint under the list tells the admin to keep typing. It reuses `linkModal.searchHint`, so no new key is needed.
    - `sends one request when Add guardian is pressed twice`: the POST is held unresolved; `await act(async () => { add.click(); add.click(); })` → exactly one POST; the button then shows "Adding…" and is disabled.
    - `requires a guardian to be chosen`: search mode, nothing chosen, submit → "Choose an existing guardian or enter a new one." and no POST.
  - `guardian-dialogs.test.tsx`:
    - `GuardianFormModal saves the details with a normalized phone`: change Phone to "09 123 456 780" → PATCH `/api/admin/guardians/5/` with `{ full_name, name_my, phone: "09123456780", email }`; a `400 { phone: [...] }` lands on Phone.
    - `LinkGuardianAccountModal lists only free parent accounts and links one`: GET `/api/admin/guardians/account-options/`; choose → POST `/api/admin/guardians/5/link-account/` `{ user: 9 }`; `400 { detail: "This account is already linked to another guardian." }` → that message (Burmese in `my`); no options → "No unlinked parent accounts. Create one in Users" and a link to `/admin/users`.
    - `UnlinkGuardianAccountModal asks and unlinks`: title "Unlink parent1@demo.zeeqwat.test?"; confirm → POST `/api/admin/guardians/5/unlink-account/`.
  - `page.test.tsx`: `stubApi` answers `GET /api/admin/guardian-links/` with `{ count: 0, next: null, previous: null, results: [] }` so the existing tests keep passing. (Unmatched GETs already answer `404 {"detail": "Not found."}`, which would put the section's error alert inside the dialog.) New test `names guardian links when a student can't be deleted`: the student DELETE answers `400 { detail: "…", used_by: { enrollment: 1, guardianlink: 2 } }` → the dialog reads "Can't delete this. It is still used by: enrolments (1), guardian links (2)".
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run app/admin/students`. Expected: the new files FAIL.
- [ ] **Step 3: Implement the dialogs.**
  - `GuardianLinkModal`: React Hook Form + `zodResolver`. Create mode has a two-button mode switch (`aria-pressed`, label `linkModal.modeLabel`) between "Find an existing guardian" (default) and "Add a new guardian".
    - Search mode: `SearchBar` → `useGuardians({ search }, search.trim() !== "")`, results as buttons (name by the display rule, phone, `linkModal.children` or `noChildren`); once one is chosen, `linkModal.chosen` and "Choose another". Only page 1 (20 results) is shown; when `count > results.length`, `linkModal.searchHint` appears under the list (pre-flight M-16).
    - New mode: `guardianSchema` fields (`fields.phoneHint` as the phone hint). Once `normalizePhone(phone)` succeeds, `useGuardians({ search: normalized })` and `matchingPhone` drive the duplicate hint; each match is "Name (child, child)", joined with "; ". A match whose `students` don't include this student gets a "Link {name}" button. A match already linked to this student is marked `linkModal.alreadyLinked` and gets no button. The hint shows even when every match is already linked (pre-flight I-6).
    - Shared: relation select (`fields.chooseRelation` placeholder), "Pays the fees" (create: default `!currentPayer(links)`; edit: the link's values; `payerReplaces` with `currentPayer(links, link?.id)`'s name while ticked), "Teachers may contact" (default false; `contactHint`).
    - Submit: `useCreateGuardianLink` or `useUpdateGuardianLink`. **Double-press guard:** `const inFlight = useRef(false)`; return at once while it is true; set it before `mutate`, clear it in `onSettled`; buttons also disabled while pending. Errors: `linkErrorToFieldErrors`, fields onto the form (`guardian` → under the search), the rest to `FormAlert`, all text through `useGuardianText`. A non-`ApiError`, or an error with no usable message (HTML 500 page), shows `admin.academics.saveFailed` in the `FormAlert`, like `placeServerErrors`'s `fallback`. Success closes the dialog.
  - `GuardianFormModal`: `guardianSchema` with `placeServerErrors`; title `form.editTitle`.
  - `LinkGuardianAccountModal` / `UnlinkGuardianAccountModal`: the `LinkAccountModal` and student-unlink patterns with `useGuardianAccountOptions`, `useLinkGuardianAccount`, `useUnlinkGuardianAccount`.
- [ ] **Step 4: Implement `GuardiansSection`** and the `StudentDetailModal` line.
  - An `h3` "Guardians", the "No fee payer" warning badge when links exist and none pays, and the "Add guardian" button.
  - One card per link, in API order: name, relation, phone link, email, badges (`payer` info; `contact` success or `hidden` neutral), login email or `card.noLogin`, `card.siblings` (names by the display rule, joined with "၊ " in Burmese and ", " in English) when `other_students` isn't empty.
  - Card actions in a `role="group"` labelled `actions.label`: Edit link, Edit details, Link login / Unlink login, Unlink (outline buttons that wrap at 390 px).
  - One dialog at a time with a bumped `key`, as `StudentDetailModal` does. The unlink confirm (`unlinkLink.*`, with `payerWarning` when that link pays) is a `Modal` inside the section; its errors go through `useGuardianText`.
- [ ] **Step 5: Run the tests.** `npx vitest run app/admin/students`. Expected: PASS, including every existing Students page test.
- [ ] **Step 6: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 7: Commit.**

```bash
git add frontend/app/admin/students/GuardiansSection.tsx frontend/app/admin/students/GuardianLinkModal.tsx \
  frontend/app/admin/students/GuardianFormModal.tsx frontend/app/admin/students/LinkGuardianAccountModal.tsx \
  frontend/app/admin/students/StudentDetailModal.tsx frontend/app/admin/students/GuardiansSection.test.tsx \
  frontend/app/admin/students/GuardianLinkModal.test.tsx frontend/app/admin/students/guardian-dialogs.test.tsx \
  frontend/app/admin/students/page.test.tsx
git commit -m "admin: guardians section in the student dialog with add, edit, login and unlink dialogs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Guardian list page and guardian dialog

**Files:**
- Create: `frontend/app/admin/students/guardians/page.tsx`, `frontend/app/admin/students/guardians/GuardianDetailModal.tsx`
- Modify: `frontend/app/admin/students/page.tsx` (header: a "Guardians" outline button linking to `/admin/students/guardians` beside "Create student", in a wrapping `flex gap-(--space-2)` group like `app/admin/users/page.tsx`; hidden on 403), `frontend/app/admin/students/page.test.tsx` (one new test)
- Test: `frontend/app/admin/students/guardians/page.test.tsx`

**Interfaces:**
- Consumes: Task 4's `useGuardians`, `useGuardian`, `useDeleteGuardian`, `readGuardianFilters`, `useGuardianText`; Task 5's `GuardianFormModal`, `LinkGuardianAccountModal`, `UnlinkGuardianAccountModal`; `DataTable`, `SearchBar`, `Pagination`, `EmptyState`, `Loading`, `ToneBadge`, `Modal`, `DeleteRecordModal`, `useUrlFilters`, `DRF_PAGE_SIZE`, `localName`.
- Produces:
  - `export default function GuardiansPage()` (inside `<Suspense fallback={<Loading />}>`)
  - `GuardianDetailModal({ guardianId, open, onOpenChange, afterDeleteFocus }: { guardianId: number | null; open: boolean; onOpenChange: (open: boolean) => void; afterDeleteFocus: RefObject<HTMLElement | null> })`

- [ ] **Step 1: Write the failing tests** in `guardians/page.test.tsx` (`createNavigationMock("/admin/students/guardians")`, `setTestUrl` in `beforeEach`, `fetch` by path). Rows: "Daw Mya Mya" (`09123456789`, students "Htet Arkar", user parent2) and "U Kyaw Soe" (students "Min Khant", "Shwe Yi", no user).
  - `lists guardians with phone, children and login`: h1 "Guardians"; row 1 cells contain "Daw Mya Mya", "09123456789", "Htet Arkar", "parent2@demo.zeeqwat.test"; row 2 "Min Khant, Shwe Yi" and "No login".
  - `keeps search and page in the URL`: `setTestUrl(…, "?search=mya&page=2")` → fetch `/api/admin/guardians/?search=mya&page=2`; typing a new search (fake timers past the delay) → `window.location.search` has `search=…` and no `page`.
  - `goes back to page 1 when the page is past the end`: `?page=9` answers 404 → the next fetch has no `page`.
  - `shows the empty states`: `count: 0` with no search → "No guardians yet" and "Open a student and add their parent or guardian."; with a search → "No guardian matches your search."
  - `shows a no-access state for a 403`: "You don't have access to guardians", no table.
  - `offers a retry when the list can't be loaded`: 500 → "We couldn't load the guardians" and "Try again".
  - `opens a guardian with their students and actions`: click row 1 → `GET /api/admin/guardians/5/`; the dialog shows "Linked students", "Htet Arkar" with "Mother", "Pays the fees", "Teachers may contact", and the buttons "Edit", "Unlink login", "Delete".
  - `keeps Delete disabled while students are linked`: the "Delete" button is `disabled` and "Unlink every student first" is its description (`aria-describedby`).
  - `deletes a guardian with no students`: a guardian with `students: []` → Delete enabled; confirm "Delete U Kyaw Soe?" → `DELETE /api/admin/guardians/6/`; the list refetches; focus goes to the page heading (`afterDeleteFocus`: `document.activeElement` is the `h1` "Guardians"; pre-flight I-5).
  - `shows why a delete was refused`: DELETE answers `400 { detail: "…", used_by: { guardianlink: 1 } }` (a student was linked meanwhile) → "Can't delete this. It is still used by: guardian links (1)".
  - `uses Burmese names in Burmese`: locale `my`, `name_my` "ဒေါ်မြမြ" → shown in the row.
  - `app/admin/students/page.test.tsx`: `links to the guardian list from the header`: a link named "Guardians" with `href="/admin/students/guardians"`.
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run app/admin/students/guardians app/admin/students/page.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement the page.**
  - Header: `nav.guardians` h1 and `list.subtitle`. No create button (spec). The `h1` takes the `afterDeleteFocus` ref and `tabIndex={-1}`, because the shared `SearchBar` accepts no ref and stays untouched (pre-flight I-5).
  - `SearchBar` (`list.searchLabel`, `linkModal.searchPlaceholder`).
  - `DataTable` (`list.caption`, `onRowClick` opens the dialog). Columns: Name (display rule), Phone, Children (names by the display rule, joined), Login (email or `card.noLogin`). Then `Pagination` (`DRF_PAGE_SIZE`).
  - States: 401 `Loading`; 403 forbidden `EmptyState`; error with retry; a 404 on page > 1 resets to page 1 (as `app/admin/users/page.tsx` does with `outOfRange`).
- [ ] **Step 4: Implement `GuardianDetailModal`** and the Students header button.
  - Uses `useGuardian(guardianId)`. Shows name (with `name_my` as the description, `lang="my"`), phone link, email, login.
  - "Linked students": a list of name (display rule) and admission number, the relation, badges (`payer`; `contact` / `hidden`), and an "Inactive" neutral badge for an inactive student.
  - Buttons: Edit (`GuardianFormModal`), Link login / Unlink login (Task 5's dialogs), Delete (destructive; `disabled` with `detail.deleteHint` while `students.length > 0`), which opens `DeleteRecordModal` (`detail.deleteTitle`, `useDeleteGuardian`).
  - One dialog at a time with a bumped `key`.
- [ ] **Step 5: Run the tests.** Same command as Step 2. Expected: PASS.
- [ ] **Step 6: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 7: Commit.**

```bash
git add frontend/app/admin/students/guardians/page.tsx frontend/app/admin/students/guardians/GuardianDetailModal.tsx \
  frontend/app/admin/students/guardians/page.test.tsx frontend/app/admin/students/page.tsx \
  frontend/app/admin/students/page.test.tsx
git commit -m "admin: guardian list under Students with the guardian dialog" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Integration, end-to-end test, PR text

**Files:**
- Create: `frontend/e2e/guardians.spec.ts`
- Modify if needed: tests from Tasks 2–6 whose fixtures miss a request the merged code now makes (fix fixtures, not behaviour). Commit each separately: `git add` each fixed test file by its path (never a folder), message `admin: <which test> answers the merged code's requests` plus the co-author line (pre-flight M-14).
- Local only, never committed: `frontend/playwright.3100.config.ts`

**Interfaces:**
- Consumes: every earlier task merged into `dev/admin-guardians`; the accounts `admin@e2e.zeeqwat.test` and `parent@e2e.zeeqwat.test` (password `Demo-pass-2026`); the HTTP contract.

- [ ] **Step 1: Check the merge.** `git log --oneline -10` on `dev/admin-guardians` shows six `--no-ff` merges; `git status` is clean.
- [ ] **Step 2: Run every check.** Backend (Global Constraints, `POSTGRES_DB=zeeqwat_guardians`) and frontend `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 3: Start a fresh stack on 3100/8100.** `CREATE DATABASE zeeqwat_e2e_guardians`. In the worktree's `backend/` with `POSTGRES_DB=zeeqwat_e2e_guardians` and `FRONTEND_URL=http://localhost:3100`: `"$PY" manage.py migrate`, then `"$PY" manage.py seed_finance` (the output lists `parent@e2e.zeeqwat.test`). Start `"$PY" manage.py runserver 8100 --noreload` (same environment) and `BACKEND_URL=http://localhost:8100 npm run dev -- -p 3100` in the background (tool background mode, not `&`), and record their PIDs. Write the local `playwright.3100.config.ts`. Warm `/login`, `/admin/students` and `/admin/students/guardians`.
- [ ] **Step 4: Write `guardians.spec.ts`.** Conventions from `academic-setup.spec.ts`: `RUN = Date.now().toString().slice(-6)`, `test.use({ actionTimeout: 10_000 })`, `signIn` with the right password only, the `adminApi(page)` helper with `X-CSRFToken`, `fitsWidth(page)`. Everything runs in the E2E Test School as `admin@e2e.zeeqwat.test`.
  - **Setup:** two students through `POST /api/admin/students/` ("E2E Kid A ${RUN}", "E2E Kid B ${RUN}", admission numbers `E2E-G-${RUN}-1` / `-2`). Release `parent@e2e` (a failed earlier run may still hold it): read every page of `GET guardians/` (the E2E school has only e2e guardians), and `POST unlink-account/` on any guardian whose `user.email` is `parent@e2e.zeeqwat.test`. Search can't find it, because `search` matches the guardian's own email, not the login's.
  - **Record names.** Every record carries `RUN`: the flow uses "E2E Kid A/B ${RUN}" and "E2E Guardian One/Two ${RUN}"; the phone test uses "E2E Kid P ${RUN}" and "E2E Guardian Phone ${RUN}" (phone `09${RUN}33`).
  - **Cleanup (`afterEach`, soft-failing, as in `academic-setup.spec.ts`):** for guardians found with `?search=E2E Guardian` whose names end in this `RUN`: delete their links, unlink their logins, delete them. Then delete this run's students (found with `?search=E2E Kid`, names ending in `RUN`).
  - **Button names.** Playwright's `name` matches substrings, so "Unlink" would also match "Unlink login". Card buttons are found inside the card's `role="group"` (`Actions for <guardian name>`) with `exact: true`, e.g. `page.getByRole("group", { name: "Actions for E2E Guardian Two ${RUN}" }).getByRole("button", { name: "Unlink", exact: true })` (pre-flight M-13).
  - **`admin adds guardians, moves the payer, links siblings and a parent login`:**
    1. `/admin/students`, search "E2E Kid A ${RUN}", open it. In "Guardians": "Add guardian" → "Add a new guardian", Name `E2E Guardian One ${RUN}`, Phone `09 ${RUN} 11`, relation Father, "Pays the fees" is pre-ticked, tick "Teachers may contact", "Add guardian". The card shows "Pays the fees" and "Teachers may contact", and the phone link `tel:09${RUN}11`.
    2. "Add guardian" → new `E2E Guardian Two ${RUN}`, Phone `09${RUN}22`, Mother; tick "Pays the fees" → "Replaces E2E Guardian One ${RUN} as the fee payer." → add. Card One no longer has "Pays the fees"; card Two has it.
    3. Open "E2E Kid B ${RUN}", "Add guardian", search `E2E Guardian One ${RUN}` → the result shows "Children: E2E Kid A ${RUN}"; choose, relation Father, add. The card shows "Also guardian of: E2E Kid A ${RUN}".
    4. On that card "Link login" → choose "E2E Parent (parent@e2e.zeeqwat.test)" → the card shows `parent@e2e.zeeqwat.test`. `GET guardians/<id>/` → `user.email` is `parent@e2e.zeeqwat.test`.
    5. Back on Kid A, "Unlink" (exact, in card Two's action group) → it warns "E2E Kid A ${RUN} will have no fee payer." → confirm; the "No fee payer" badge shows. Students header "Guardians" → `/admin/students/guardians`; search `E2E Guardian Two ${RUN}`; open it; Delete is enabled; confirm → the row is gone.
  - **`guardian screens fit a phone`** (`test.describe` with `viewport: { width: 390, height: 844 }`): create "E2E Kid P ${RUN}" and "E2E Guardian Phone ${RUN}" through the API (`POST guardian-links/` with `new_guardian`). The student dialog with the Guardians section, the "Add guardian" dialog (both modes) and `/admin/students/guardians` each satisfy `fitsWidth`, and the dialogs' bounding boxes are ≤ 390 px wide.
- [ ] **Step 5: Run the new spec, the whole suite, then the new spec again** (rerun safety): `npx playwright test --config playwright.3100.config.ts e2e/guardians.spec.ts`, then `npx playwright test --config playwright.3100.config.ts`, then the first command again. Expected: all green, including `foundation.spec.ts` (unchanged 9 unbuilt sections) and `academic-setup.spec.ts` (the Students page now has the Guardians button and section).
- [ ] **Step 6: Stop the two servers this task started**, by PID. Leave `zeeqwat_e2e_guardians` and report its name.
- [ ] **Step 7: Commit** (not the 3100 config).

```bash
git add frontend/e2e/guardians.spec.ts
git commit -m "admin: guardians end-to-end tests" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 8: Draft the PR text in the report** (don't push, don't open it). Title "Admin: Guardians & parent links (slice 5)". The body has:
  - a summary and the test results
  - notes for teammates: Aent (`children_for_parent`, `parent_can_see_student`, `guardian_for_user`; `lib/mm-phone.ts` copies `payment-rules.ts`); Sai (`fee_payer` may be `None`; `normalize_mm_phone` for `payer_phone`); Chan (`guardian_contacts` only, never `guardians_for`)
  - the open questions from the spec's "Open for the team"
  - the wave-merge points: the user count (ruling 6), `admin.academics.usedBy.guardianlink`, the `seed_bulk` line
  - the expected wave-merge conflicts (ruling 15, pre-flight M-12): `admin-nav.ts` lines 33/34 (the Students `subPages` block next to Faculty's `built` flip); `seed_demo.py` imports and account lines; `config/urls.py` imports and register lines; the tail of `docs/i18n.md` "Please check"; team guide §7b/§7c/§7d (all inserted before "## 8. Tests"); the user counts in `test_seed_demo.py` / `test_seed_bulk.py`
  - It ends with the Claude Code line.
