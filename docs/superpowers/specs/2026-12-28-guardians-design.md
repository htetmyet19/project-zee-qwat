# Admin slice 5: Guardians & parent links

**Owner:** Htet Myet (Admin module) · **Status:** approved by the owner 2026-12-28 (with the builder's calls below, and "teachers see unticked guardians not at all" confirmed) · **Starts after:** slice 3 (Academic setup) is merged (done: it is in `main` at `ede0600`), because guardians attach to its `Student` records and reuse its helpers, screens and `AuditedSchoolViewSet`.

## Wave-1 coordination

Faculty Management and School Settings are being designed and built **at the same time** on separate branches. To keep the three merges simple, this slice:
- keeps its strings in **its own namespace**, `admin.guardians`, in `messages/en.json` and `messages/my.json`. The only keys outside it are the ones the shared code needs: `nav.guardians`, `audit.actions.guardian.*`, `audit.actions.guardian_link.*` and four `audit.fields.*` labels.
- keeps its team-guide text in **its own new subsection, §7b**, placed after §7a. It doesn't edit §7a.
- puts its demo data in **its own seed module**, `_demo_guardians.py`. `seed_demo` gets one import line, one call line, and one line for an E2E parent account.
- adds **no new top-level sidebar item**. The guardian list lives at `/admin/students/guardians`, under Students (see Screens).
- adds **no new Django app**, so `config/settings.py` isn't touched.
- edits shared files only with small hooks, listed here so reviewers can check them:

| Shared file | The hook |
|---|---|
| `backend/config/urls.py` | Two `admin_router.register(...)` lines, and the two viewset names added to the existing `apps.students.api` import |
| `backend/apps/audit/models.py` | 8 `AuditAction` entries, inserted **right after** `STUDENT_ACCOUNT_UNLINKED`, not at the end, where the other slices will append |
| `frontend/lib/audit-format.ts` | The same 8 actions after `"student.account_unlinked"`; 4 fields (`guardian`, `relation`, `pays_fees`, `teachers_may_contact`) after `"student"` |
| `frontend/lib/admin-nav.ts` | One `subPages` entry on the Students item |
| `frontend/messages/*.json` | The keys listed above |
| `backend/apps/accounts/management/commands/seed_demo.py` | Import, call, one E2E account line |
| `docs/team-guide.md`, `docs/i18n.md` | New §7b; a "Guardians" group in the "Please check" list |

Not touched: `schools/api_base.py`, `config/settings.py`, `types/api.ts` (the new types go in their own file), the sidebar and layout components.

## Why

Three teammates are waiting for guardian records:
- **Parents** (Aent) can't leave sample data until the server knows which children belong to a parent login. Today `frontend/app/parents/_lib/data.ts` filters a hard-coded `LINKED_CHILD_IDS`.
- **Finance** (Sai) needs the student's fee payer. `docs/parents/finance-api.md` notes that the payer is often not the parent who signed in. `docs/finance.md` lists `my-children/` and messages to parents as waiting for these records.
- **Faculty** (Chan) needs a guardian's phone number to call home, but only when the school allows it.

Slice 3 deferred "guardians, the fee payer, sibling links, guardian contact permission" to this slice. This slice builds the guardian part of Admin component 1.3 (student records).

## Goals

- **Guardians are school records, separate from logins.** Name, optional Burmese name, phone, optional email. Many guardians never have a login.
- **Login link:** a guardian may be linked to **one** parent-role login of the same school that isn't linked to another guardian. This works the same way students link to student logins.
- **Links to students:** a guardian is linked to one or more students. Each link has:
  - the **relation** (mother, father, grandparent, other guardian)
  - **"pays the fees"**: at most **one** fee payer per student
  - **"teachers may contact"**
- **Siblings** are derived: students who share a guardian. There is no sibling table.
- **The phone rule:**
  - Office staff (school admin, finance) always see a guardian's phone number.
  - A student's teachers see it only for guardians whose link is ticked "teachers may contact". The existing `teacher_can_see_student` rule decides who the student's teachers are.
  - Nobody else sees it.
- **Admin screens:** a Guardians section in each student's detail dialog, a small searchable guardian list for reusing one guardian across siblings, and linking a guardian to a parent login. School admins only, bilingual, work at 390 px, every change audited.
- **Read helpers for teammates**, documented in team guide §7b (full list below).
- **Demo data** for the 20 demo students, with `parent1` and `parent2` linked to their children.

## Non-goals (later slices or other owners)

| Not in this slice | Goes to |
|---|---|
| The Parents portal's own API (`my-children/`, child pages, payments) that calls `children_for_parent` | Parents (Aent). `docs/finance.md` also lists `my-children/` under Finance; the team decides who builds it (see Open) |
| Messages and notifications to guardians | Communication (wave 2) |
| Admissions (an applicant's guardian before a student record exists) | Admissions slice |
| Payer details on payments (`payer_name`, `payer_phone`) | Finance PR 2/3 |
| Creating a parent login from the guardian screen | Later. The admin creates the login in Users (Part 2), then links it here |
| Guardian address, occupation, national ID, photo | Later, if a school asks |
| Pick-up permissions, custody notes, emergency-contact order | Later |
| Guardian names or phones in the Students portal (`GET /api/student/details/` asks for them) | Undecided by the owner (see Open) |
| Excel import of guardians | Later |

## Anti-goals (a failure even if it "works")

- A guardian, link or login link visible or writable across schools, including linking another school's student, guardian or parent login.
- A guardian's phone number or email shown to a teacher when the link isn't ticked "teachers may contact", or to a teacher who doesn't teach the student.
- A phone number reaching anyone outside the phone rule: students, parents (even of the same child), other schools, the super admin.
- Two fee payers for one student, even when two requests race.
- A parent login linked to two guardians, or a parent seeing a child who isn't linked to them.
- Losing history: deleting a guardian or a student while links still use it.
- Teammates querying the guardian tables themselves instead of using the helpers, or using `guardians_for` in a teacher's view.
- English-only screens, or screens that break on phones.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| A. Guardians are parent logins (link `User` rows to students) | Simple, but every guardian would need an email and an account. Most guardians never sign in, and the fee payer is often not the parent who has the login. | Rejected by the owner |
| **B. Guardians are school records with an optional parent login, linked to students through a link record** | One table for people, one for links. The payer and contact choices belong to the link, because the same person can be the payer for one child and not for another. | **Chosen by the owner** |
| C. Flags on the student (`father_name`, `mother_phone`, ...) | No reuse across siblings, no login link, and only fixed relations. | Rejected |

**Where the code lives (builder's call): in `backend/apps/students/`, not a new app.**
- A guardian exists only for students, and the helpers sit next to `teacher_can_see_student` and `student_for_user`, which they use.
- Teammates already import from `apps.students.selectors`.
- No new app means no edit to `INSTALLED_APPS`. Faculty Management may add its own app at the same time.
- No wave-1 slice touches `apps/students`, so its files and migrations don't conflict. The migration is `students/0002_guardians.py`.

## Data model (builder's calls, stated for review)

Every model has a `school` foreign key. Views use `AuditedSchoolViewSet` (school-scoped, audited, `IsSchoolAdmin`). Serializers use the fail-closed `SchoolScopedSerializer`, so every related field must be scoped to the user's school.

| Model | Fields | Rules |
|---|---|---|
| `Guardian` | school, full_name, name_my (optional), phone, email (optional), user (OneToOne to a parent-role User, nullable, `SET_NULL`, `related_name="guardian_record"`), created_at | phone is required and saved in one form (below); phone and email are **not** unique (a household may share a phone); email is saved lowercase; a linked user must have role `parent`, the same school, be active, and not be linked to another guardian (the OneToOne is the backstop); sorted by name, then phone |
| `GuardianLink` | school, student (FK `Student`, `PROTECT`, `related_name="guardian_links"`), guardian (FK `Guardian`, `PROTECT`, `related_name="links"`), relation, pays_fees (default false), teachers_may_contact (default false), created_at | **unique (student, guardian)**; **at most one `pays_fees=True` per student** (partial unique constraint `one_fee_payer_per_student`); student and guardian from the user's school; student and guardian are fixed after create; verbose name "guardian link" |

**Relation** (`GuardianRelation`): `mother`, `father`, `grandparent`, `guardian` (shown as "Other guardian": an aunt, uncle, older sibling or legal guardian). The codes are fixed. The labels live in `admin.guardians.relation.*`.

**Phone format.** The same rule the Parents payment form already uses (`normalizePhone` in `app/parents/_lib/payment-rules.ts`):
- Accept `09` or `+959` followed by 7 to 9 digits, with spaces or dashes, and Burmese digits (၀–၉).
- Always save `09` followed by the digits, e.g. `09123456789`.
- Anything else is refused: "Enter a Myanmar mobile number, such as 09 123 456 789."
- Backend: `normalize_mm_phone(text) -> str | None` in `apps/students/phone.py`. Finance PR 2 may import it for `payer_phone`.
- Frontend: `normalizePhone` in a new `frontend/lib/mm-phone.ts`, with the same rule and tests. The Admin portal doesn't import from another portal's `_lib`.
- Landlines are refused. Almost every guardian has a mobile; see Open.

**Deleting.**
- `PROTECT` on both link foreign keys. A guardian with links can't be deleted, and neither can a student with guardian links. The existing `protected_detail` gives the message, e.g. "Can't delete this student. It is still used by: enrolments (1), guardian links (2)." Nothing in `api_base.py` changes.
- Unlinking (deleting a link) is always allowed and audited. A guardian left with no links can be deleted.

**The fee payer.**
- A student may have no payer. Finance handles `fee_payer(student) is None`.
- Ticking "pays the fees" on a link **moves** the payer: in one transaction the student row is locked (`select_for_update`), the other payer link is unticked, and both changes are audited. This works like "Set as current" for years.
- If two requests still race, the partial unique constraint fails and the API answers `400 {"detail": "Another guardian was just made the fee payer. Reload and try again."}` (through `integrity_messages`).

**Login link.** It works like the student link (`students/services.py`): lock the user row, then the guardian; refuse if the guardian already has a login or the login is taken. Unlinking keeps the guardian record. The helpers only treat a login as a parent while its role is `parent`. If Part 2 later changes the role, the link stays, but `children_for_parent` returns nothing.

**Audit.** Every create, update and delete goes through `record_audit`:
- Guardian: `guardian.created/updated/deleted` with `full_name`, `name_my`, `phone`, `email`; `guardian.account_linked/account_unlinked` with `user` (the email), like students.
- Link: `guardian_link.created/updated/deleted` with `student`, `guardian`, `relation`, `pays_fees`, `teachers_may_contact`.
- Phone numbers appear in the audit log. Only school admins can read it, and they may see phones anyway.

## API (under `/api/admin/`, school admins only: 401 signed out, 403 other roles)

| Endpoint | Purpose |
|---|---|
| `guardians/?search=&page=` (list, create, retrieve, update, delete) | Guardians. `search` matches name, Burmese name, email, and phone (the search text is normalized first, so "09 123" and "+959123" both find `09123…`) |
| `POST guardians/{id}/link-account/` with `{user}` · `POST guardians/{id}/unlink-account/` | Link or unlink a parent login |
| `GET guardians/account-options/` | Active parent logins of this school that no guardian uses yet (not paginated) |
| `guardian-links/?student=&guardian=` (list, create, update, delete) | Links. Delete means unlink |

**A guardian row:** `id`, `full_name`, `name_my`, `phone`, `email`, `user` (`{id, full_name, email}` or null), and `students`: `[{id, full_name, name_my, admission_no, is_active, relation, pays_fees}]`, sorted by name. The list uses this to show a guardian's children, so the picker can spot siblings. `user` and `students` are read-only.

**A link row:** `id`, `student`, `guardian`, `relation`, `pays_fees`, `teachers_may_contact`, plus read-only:
- `guardian_detail` (`id`, `full_name`, `name_my`, `phone`, `email`, `user`)
- `student_name`, `student_name_my`, `student_admission_no`
- `other_students`: the guardian's other linked students `[{id, full_name, name_my}]`, which the screen shows as siblings

Links are sorted with the payer first, then by guardian name.

**Creating a link** takes exactly one of:
- `guardian`: an existing guardian's id, or
- `new_guardian`: `{full_name, name_my, phone, email}`. The guardian and the link are created in **one transaction** with two audit entries, so a failed link never leaves an orphan guardian.

Both or neither gives `400 {"guardian": ["Choose an existing guardian or enter a new one."]}`.

**Updating a link:** `relation`, `pays_fees`, `teachers_may_contact`. `student` and `guardian` are read-only after create.

**Errors** use the existing shapes. Another school's ids are 404 in the URL, and 400 "Invalid pk" in a body (scoped querysets).
- "This guardian is already linked to this student." (`guardian`, and the race constraint `guardian_link_unique`)
- "Enter a Myanmar mobile number, such as 09 123 456 789." (`phone`)
- "This account is already linked to another guardian." · "Unlink the current account first." · "This guardian has no linked account." (`detail`)
- The payer race message above.

A link may be added to an inactive student, so a student who left keeps a payer for an unpaid balance.

## Read helpers for other modules (the shared contract)

All in `apps/students/selectors.py`. All of them filter by school and never raise for "nothing found". Siblings, children and links include inactive students; each `Student` carries `is_active`, so callers can filter.

| Helper | Returns | For |
|---|---|---|
| `children_for_parent(user) -> QuerySet[Student]` | The students linked to the guardian record of `user`, by name. Empty unless `user` has role `parent` and a guardian record in its school | Parents |
| `parent_can_see_student(user, student) -> bool` | `True` when the student is linked to `user`'s guardian record. Never across schools. `children_for_parent` returns exactly these students | Parents, Finance |
| `guardian_for_user(user) -> Guardian \| None` | The guardian record linked to a parent login | Parents, Finance |
| `guardians_for(student) -> QuerySet[Guardian]` | The student's guardians, payer first, then by name. Each carries this link's `relation`, `pays_fees` and `teachers_may_contact`. **Contains phone numbers: office staff only** | Finance, Admin |
| `fee_payer(student) -> Guardian \| None` | The guardian whose link pays the fees, or `None` | Finance |
| `guardian_contacts(student, for_user) -> list[GuardianContact]` | The guardians `for_user` may contact, with the phone rule applied (below) | Faculty |
| `siblings(student) -> QuerySet[Student]` | Other students of the same school who share at least one guardian, each once, by name; the student is left out | Finance, Parents, Faculty |

Three helpers go beyond the owner's list. Each is justified here:
- `parent_can_see_student` is the 404 check that every Parents and Finance endpoint taking a child id needs (`data.ts`: "an unlinked child and an unknown ID both give the same 404"; `finance-api.md` §6). It mirrors `teacher_can_see_student`.
- `guardian_for_user` lets Finance fill in the payer name and phone for a parent's payment, and lets the Parents portal show "You are recorded as …".
- `GuardianContact` is a small frozen dataclass, not a model, so a caller can't reach fields the rule hides: `guardian_id`, `full_name`, `name_my`, `relation`, `phone`, `email`.

**`guardian_contacts`: the phone rule in one place.** Email follows the same rule as phone (builder's call: it is contact data too).

| `for_user` | Gets |
|---|---|
| School admin or finance user of the student's school | Every guardian, with phone and email |
| Faculty user where `teacher_can_see_student(for_user, student)` is true | Only guardians whose link is ticked "teachers may contact", with phone and email |
| Faculty user who doesn't teach the student | `[]` |
| Anyone else (student, parent, super admin, another school) | `[]` |

Builder's call: a teacher doesn't see unticked guardians **at all**, not even their names. "Ticked" then means "visible to teachers", which is one simple rule. The owner should confirm this (see Open). `teacher_can_see_student` uses the current year and includes students who left, exactly as in §7a.

## Screens (Admin portal; bilingual; work at 390 px)

**1. Guardians section in the student detail dialog** (`app/admin/students/GuardiansSection.tsx`, added to `StudentDetailModal` with one line under the action buttons)
- A "Guardians" heading and an "Add guardian" button.
- One card per guardian:
  - name (display rule for `name_my`), relation, phone as a `tel:` link, email
  - badges: "Pays the fees" (info), and "Teachers may contact" (success) or "Hidden from teachers" (neutral)
  - login: the email, or "No login"
  - "Also guardian of: Su Myat Noe" from `other_students`; these are the siblings
- Card actions: "Edit link" (relation, payer, contact), "Edit details" (name, phone, email), "Link login" / "Unlink login", "Unlink".
- Unlinking the fee payer warns: "Aung Myat will have no fee payer."
- If the student has guardians but no payer, a warning badge reads "No fee payer".
- Empty state: "No guardians yet. Add the parent or guardian who looks after this student."

**2. Add guardian dialog** (`GuardianLinkModal.tsx`, also used for "Edit link")
- It opens on **"Find an existing guardian"**: a `SearchBar` over `guardians/?search=`. Each result shows name, phone and their children, so the admin can reuse a guardian for a sibling. Guardians already linked to this student are shown but can't be chosen.
- "Add a new guardian" switches to a form: name, Burmese name (optional), phone, email (optional). When the phone matches existing guardians, a hint reads "Already recorded: Daw Mya Mya (Htet Arkar). Link this guardian instead?"
- Shared fields:
  - relation (select)
  - "Pays the fees": pre-ticked when the student has no payer; when another guardian pays, the hint reads "Replaces U Tun Tun as the fee payer."
  - "Teachers may contact": unticked by default (builder's call: consent is given, not assumed); hint "The student's teachers will see this guardian's name, phone and email."
- Builder's call: the dialog opens on search, not on the new-guardian form, so duplicate guardians are rare.

**3. Guardian list** at **`/admin/students/guardians`** (`app/admin/students/guardians/page.tsx`)
- A searchable, paginated `DataTable`: name, phone, children, login. Search and page live in the URL (`useUrlFilters`).
- Reached from a "Guardians" button in the Students page header, like Users → Audit log.
- A row opens a guardian dialog with the details, the linked students (relation and badges), and Edit, "Link login" / "Unlink login" and Delete. Delete is disabled with the hint "Unlink every student first" while links exist.
- There is no "create" button here. Builder's call: guardians are added from a student, so the list doesn't fill with guardians who have no children.
- **Nav (builder's call): no new sidebar item.** The path sits under `/admin/students`, so the Students item stays highlighted with no change. One `subPages` entry (`{ key: "guardians", href: "/admin/students/guardians" }`) makes the breadcrumb read "Admin / Students / Guardians". Why: guardians belong to student records, the sidebar is already 14 items long, and Faculty and Settings are editing other lines of `admin-nav.ts` (their own items' `built` flags), so one line on the Students item doesn't conflict.

**4. Link login dialog** (`LinkGuardianAccountModal.tsx`): the same pattern as `LinkAccountModal`. The picker lists `guardians/account-options/` only. It is opened from the card or the guardian dialog.

**Shared rules for all four screens**
- Shared components: `DataTable`, `Modal`, `FormInput`, `ToneBadge`, `SearchBar`, `Pagination`, `EmptyState`, `Loading`.
- A 403 shows the "no access" `EmptyState`, as on the Students page.
- Server messages are translated by a small `useGuardianText` (`admin.guardians.messages.*`), which falls back to `useAcademicText` for the shared "Can't delete…" message.
- New files: `services/guardians.ts` (TanStack Query hooks), `types/guardians.ts` (row shapes; reuses `PersonOption`), `lib/guardian-form.ts` (Zod schemas), `lib/mm-phone.ts`. Every mutation invalidates the guardian list, the student's links, and the guardian's dialog.

## Demo data (`_demo_guardians.py`, called from `seed_demo`)

`seed_guardians(demo, north, parent_users)` runs inside the same transaction as `seed_academics`, right after it, because it needs the students. It is idempotent:
- Guardians are matched by school and phone. The seeded phones are distinct fake numbers in `0900000xxxx`.
- Links are matched by (student, guardian).
- Like `_demo_academics`, it first releases anything an admin's edits left holding a seeded value:
  - another guardian holding the `parent1`/`parent2` login is unlinked
  - another payer link on a seeded student is unticked
- Rows an admin added are kept. It writes no audit entries.

Demo Private School (names follow `seed_demo` and the Parents sample, where U Tun Tun is the parent of Aung Myat and Su Myat Noe, and Htet Arkar is another family's child):

| Guardian | Relation | Login | Students | Payer | Teachers may contact |
|---|---|---|---|---|---|
| U Tun Tun (ဦးထွန်းထွန်း), `09000000001`, `tun.tun@demo.zeeqwat.test` | father | `parent1` | Aung Myat (DPS-0001, KG A), Su Myat Noe (DPS-0002, KG B) | both | yes |
| Daw Khin Myat (ဒေါ်ခင်မြတ်) | mother | — | Aung Myat, Su Myat Noe | no | **no** |
| Daw Mya Mya (ဒေါ်မြမြ) | mother | `parent2` | Htet Arkar (DPS-0003, Grade 1 A) | yes | yes |
| U Kyaw Soe | father | — | Min Khant (DPS-0013), Shwe Yi (DPS-0014): siblings without logins | both | yes |
| Daw Aye Aye | grandparent | — | Thant Zin (DPS-0015): the payer is not a parent | yes | yes |
| Daw Wah Wah | mother | — | Khin Lay (DPS-0020, the mid-year joiner) | **no**: `fee_payer` is `None` | yes |
| One guardian each: Daw Thin Thin, U Aung Naing, Daw Nilar, U Soe Win, Daw Moe Moe, U Win Naing, Daw San San, U Myint Oo, Daw Cho Cho, Daw Yin Yin, U Than Htike, Daw Khin Khin, U Htay Aung | mother (Daw) or father (U) | — | DPS-0004 … DPS-0012 and DPS-0016 … DPS-0019, in that order | yes | yes |

That's 19 guardians and 22 links. 19 students have a payer. U Tun Tun and Daw Khin Myat show siblings.

The data demonstrates the phone rule with the existing teachers. Aung Myat is in KG A, where teacher1 is class teacher and teacher1–3 teach:
- teacher1 gets only U Tun Tun from `guardian_contacts`. Daw Khin Myat is unticked.
- teacher4 teaches no KG class, so teacher4 gets `[]`.

Also:
- North Demo School: one guardian for Kyaw Kyaw (NDS-0001), for isolation tests.
- E2E Test School: no guardians. One new account line, `parent@e2e.zeeqwat.test` (E2E Parent), so the e2e flow can link a login.

The Burmese guardian names are marked for native review.

## Testing

- **Backend: tests written first** for every rule.
  - Models and constraints: unique (student, guardian); one payer per student (the partial constraint, and two requests racing); `PROTECT` on both sides returns 400 with "guardian links (n)"; phone normalization (`+959`, spaces, dashes, Burmese digits; invalid input refused).
  - API:
    - school isolation (404 in the URL, 400 for another school's ids in a body, including `account-options`)
    - roles (401/403; finance, faculty and parent users get 403 on every endpoint)
    - search by phone in any format
    - creating with `new_guardian` is atomic: an invalid link leaves no guardian behind
    - exactly one of `guardian`/`new_guardian`
    - already linked; student and guardian fixed on update
    - moving the payer unticks the old payer and audits both
    - login link rules: role parent, same school, active, not taken, the race, unlink first
    - every audit entry
  - Helpers:
    - each helper's school isolation
    - `children_for_parent` and `parent_can_see_student` for a non-parent role, a parent without a guardian record, an inactive child, and another school
    - `fee_payer` `None`; `siblings` across two guardians, each once, without the student
    - **the `guardian_contacts` matrix:** admin, finance, a teacher with the box ticked and unticked, a teacher of a student who left, a teacher who doesn't teach the student, a class teacher only, a student, a parent of the same child, the super admin, another school's admin
  - Seed: idempotent (two runs give the same counts); `parent1` has two children and `parent2` one; at most one payer per student; Khin Lay has none; a re-run after an admin moved the `parent1` login.
- **Frontend: Vitest**
  - `normalizePhone` (same cases as the backend) and the Zod schemas
  - `GuardiansSection`: badges, "No fee payer", siblings, the display rule
  - `GuardianLinkModal`: payer pre-tick and "Replaces …" hint, duplicate-phone hint, the existing/new switch
  - the guardian list: URL filters, empty state, 403
  - the nav `subPages` and breadcrumb
- **E2E (E2E Test School):**
  1. Create a student and add a new guardian as payer with contact ticked.
  2. Add a second guardian as payer: the first loses the badge.
  3. Create a second student and link the first guardian: siblings show.
  4. Link `parent@e2e` to that guardian.
  5. Unlink a guardian, find it in the guardian list, and delete it.
  6. A 390 px check of the Guardians section, the add dialog and the guardian list.

## Open for the team

- **Confirmed by the owner (2026-12-28):**
  - Teachers see unticked guardians not at all, rather than names without phones.
  - Email follows the phone rule.
  - "Teachers may contact" is unticked by default.
  - The four relation choices.
  - Landlines are refused.
- **Students portal:** `docs/modules/students/requirements-and-api-contracts.md` asks for "parents' names" and "guardian phone" in `GET /api/student/details/`. Under the phone rule a student may not see phones. Should a student (or a parent) see their own guardians' names? Until the owner decides, `guardian_contacts` gives them `[]`.
- **Who builds `my-children/`:** the brief gives the Parents API to Aent, but `docs/finance.md` lists `my-children/` under Finance. Aent and Sai should agree. Either way it calls `children_for_parent` and `parent_can_see_student`.
- **Finance:** is a family-level helper needed (for example `students_paid_by(guardian)` for one statement per family)? It isn't built until Sai asks for it.
- **Parents:** `frontend/lib/mm-phone.ts` copies the rule in `app/parents/_lib/payment-rules.ts`. Aent may switch to the shared file later.
- **Burmese labels** for guardian, relation names, fee payer, "teachers may contact" and "hidden from teachers" go on the `docs/i18n.md` "please check" list (အုပ်ထိန်းသူ for guardian, as the list already suggests for parent/guardian). The Burmese guardian names in the demo data need a native speaker's check.
