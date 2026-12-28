# ZeeQwat team guide

Every module (Admin, Faculty, Students, Finance, Parents) must follow these rules, so the five portals look and work like one app.

**How to use this guide**
- Read it once before you start your module.
- If you use an AI assistant (Claude, Copilot, ChatGPT…), paste the **AI prompt** at the bottom into it at the start of every session.
- If a rule here blocks you, ask the Git lead (Htet Myet) before working around it.

---

## 1. Stack

- **Frontend:** Next.js 16 (App Router) + TypeScript, Tailwind CSS 4, shadcn/ui, TanStack Query, React Hook Form + Zod, next-intl, Lucide icons.
- **Backend:** Django 5.2 + Django REST Framework, PostgreSQL, session cookie + CSRF authentication (no JWT, no tokens in browser storage).
- The browser only talks to Next.js (`localhost:3000`). Next.js forwards `/api/*` to Django (`localhost:8000`). Django URLs end with a slash.

## 2. Repository layout

```
frontend/
  app/                 one folder per portal: login, admin, finance, faculty, students, parents
  components/
    layout/            DashboardLayout, Sidebar, Header + top-bar parts (shared by ALL portals)
    brand/             Logo (owl mark), Brand (owl + "ZeeQwat")
    ui/                shadcn/ui components
  hooks/               shared hooks (use-logout, ...)
  lib/                 api.ts (apiFetch + CSRF), roles.ts, nav.ts, admin-nav.ts, server-me.ts, ...
  services/            data hooks per feature (auth.ts, ...)
  messages/            en.json (English) and my.json (Burmese)
  styles/theme.css     the ONLY place colours and sizes are defined
  e2e/                 Playwright browser tests
backend/
  config/              Django settings
  apps/                schools, accounts, audit, then one app per business area
  tests/               pytest tests
docs/                  design system, i18n guide, this guide, specs and plans
infrastructure/        Docker / Nginx (production proxy rules)
```

Put your code in **your own portal folder** (`frontend/app/<your-portal>/`) and **your own backend apps**. Changes to shared folders (`components/layout`, `components/brand`, `lib`, `styles`, `backend/apps/accounts|schools|audit`, `backend/config`) need the Git lead's review.

## 3. Theme: "Padauk"

Fresh greens with padauk-flower yellow. The full rules are in [`docs/design/design-system.md`](design/design-system.md).

**Use only these CSS variables**, e.g. `bg-(--surface)` or `text-(--text-primary)` in Tailwind. **Never write hex colours in components.**

| Token | Value | Use |
|---|---|---|
| `--brand-primary` | `#35693a` | Primary buttons, links, focus ring |
| `--brand-hover` | `#2a5530` | Primary hover / pressed |
| `--brand-dark` / `--text-primary` | `#1f3320` | Headings, body text |
| `--text-secondary` | `#52634c` | Secondary text |
| `--background` | `#f4f8ea` | Page background |
| `--surface` | `#ffffff` | Cards, sidebar, header, tables |
| `--brand-accent` / `--active-bg` | `#dfeed1` | Selected nav item |
| `--active-text` | `#2a5530` | Selected nav text |
| `--hover-bg` | `#e9f1de` | Hover background |
| `--highlight` / `--on-highlight` | `#f3c53c` / `#3b2d00` | Small yellow highlights only |
| `--border` | `#d7e2c6` | Dividers, card outlines |
| `--input-border` | `#7d8e70` | Form field borders |

**Status colours.** Always pair them with text or an icon, never colour alone.

| Status | Text | Background | Meaning |
|---|---|---|---|
| success | `#1d6b3c` | `#dff2e4` | Approved, paid, present |
| warning | `#7a4b00` | `#fdeecb` | Pending, late |
| error | `#a5281f` | `#fbe1dd` | Rejected, overdue, absent |
| info | `#3c4f9a` | `#e3e8fa` | Scheduled, excused |
| neutral | `#52634c` | `#edf1e6` | Inactive, draft |

**Sizes**
- Sidebar 256 px; header 64 px.
- Buttons 40 px tall with 8 px radius.
- Cards 12 px radius with 24 px padding. Use `rounded-(--card-radius)`, **not** `rounded-xl`.
- Body text 14 px.
- Spacing 4 / 8 / 12 / 16 / 24 / 32 px.

**Style**
- Fonts: Inter + Noto Sans Myanmar.
- Light mode only, minimal shadows, no gradients or neon.

## 4. Page layout: the same in every portal

- **Wrap every page in `DashboardLayout`**, giving it your portal's nav list: `NavItem { key, href, icon, built, subPages? }`. Items with `built: false` show a "Soon" tag and a Coming soon page. `subPages` files a page that lives outside the item's path under it (e.g. `/admin/audit-log` under Users): the item stays highlighted and the breadcrumb reads "Admin / Users / Audit log".
- **Sidebar:** the ZeeQwat logo (owl + "ZeeQwat") at the top, then your nav. On phones (below the `md` breakpoint) it is hidden and a menu button at the left of the top bar opens the same nav; `DashboardLayout` does this for you.
- **Top bar (64 px):**
  - left: breadcrumb (e.g. "Faculty / Attendance"; on phones only the current page)
  - right: search box, notifications bell, profile menu (name, role, school, language, Log out)
- **Shared components that exist now:** `DashboardLayout`, `Sidebar` and `Header` (`components/layout`), `Brand` and `Logo` (`components/brand`), `ComingSoon` (`components/ComingSoon.tsx`), and the shadcn/ui components in `components/ui` (Button, Input, Label, Select, Dialog (use `Modal` instead), Sheet, DropdownMenu, Popover, Tooltip, Tabs, Table, Badge, Avatar).
- **Shared building blocks in `frontend/components/`** (from Admin Part 2). Use these instead of building your own, and import them rather than copying them into your module: a local copy of `ToneBadge`/`StatusBadge`, `DataTable`, `Modal` or `useUrlFilters` misses every later fix. If one doesn't fit, ask the Git lead before making another version:
  - `DataTable`: columns say how to render each cell; scrolls sideways inside its own box on phones; built-in loading and `empty` slots; `onRowClick` rows also work with the keyboard. Give a row one way in: either `onRowClick` alone, or a link in a cell plus `rowFocusable={false}` (as the Users list does), so keyboard users don't tab to each row twice.
  - `StatCard`: dashboard metric (label, big number or preformatted text such as "50+", icon, optional note); pass `value={undefined}` while loading.
  - `StatusBadge` shows a user's account status; `ToneBadge` (same file) is for your own statuses (paid, overdue, present...): pick a tone, pass a translated label.
  - `FormInput`: labelled text field with hint and error text; spread React Hook Form's `register()` into it.
  - `Modal`: **always use this, never shadcn's raw `Dialog`** (the raw one has an English-only close label). If the action removes the button that opened it, pass `returnFocusTo` so focus lands somewhere sensible.
  - `SearchBar`: reports the typed text after a 300 ms pause; Enter, or leaving the box, applies it at once.
  - `Pagination`: "21–40 of 45" and Previous / Next for DRF page-number lists. Pass `pageSize={DRF_PAGE_SIZE}` from `lib/api.ts` (20, the backend's `PAGE_SIZE`; the API doesn't send it).
  - `Loading`: spinner with a screen-reader label, for a section or table body.
  - `EmptyState`: no results, not found, no access or a load error; add an `action` such as a Retry button.
  - `useUrlFilters` (`hooks/use-url-filters.ts`): keeps a list's filters and page number in the URL, so Back, reload and shared links keep the place. The page needs a `<Suspense>` boundary.
  - `ActivationLinkPanel` (`app/admin/users/`) is Admin-specific (one-time activation links); don't import it into other portals.
- **Don't** create your own layout, colours, logo or logout.

## 5. Logo

- In the app: `<Brand />` (owl + name) or `<Logo />` (owl only) from `components/brand`. Never recolour, stretch or redraw it.
- The full poster logo (`docs/design/zeeqwat-logo.jpg`) is for reports and slides only.

## 6. Text and languages

- **All visible text** goes in `frontend/messages/en.json` **and** `frontend/messages/my.json`, read with next-intl (`useTranslations` / `getTranslations`). No hard-coded English in components.
- **Burmese must be Myanmar Unicode, never Zawgyi.**
- A test fails if the two files don't have the same keys. See [`docs/i18n.md`](i18n.md).
- Burmese text needs more line height. Check that your buttons and menus don't cut off Burmese words.

## 7. Data and security rules

- **Roles:** `super_admin`, `school_admin`, `finance`, `faculty`, `student`, `parent`.
- **Portal paths:** `/admin`, `/finance`, `/faculty`, `/students`, `/parents`.
- **School isolation:** every school-owned table has a `school` foreign key, and every API filters by the signed-in user's school using `SchoolScopedMixin`. Another school's record returns **404**.
  - **The mixin comes first:** `class StudentList(SchoolScopedMixin, generics.ListCreateAPIView)`. Put after the generic view, it does nothing.
  - **The server sets the school.** The mixin saves creates and updates with the user's school. In your serializer make `school` read-only (`read_only_fields = ["school"]`) or leave it out; never let the client send it.
  - **Scope every related field** (e.g. a `classroom` or `student` foreign key in your serializer) to the user's school, e.g. in the serializer's `__init__`: `self.fields["classroom"].queryset = Classroom.objects.filter(school=self.context["request"].user.school)`. Otherwise a client can link your record to another school's record by id.
  - If `school_field` goes through a relation (e.g. `"student__school"`), override `perform_create`/`perform_update` to check the related object belongs to `request.user.school`.
- **Permissions:** check roles **on the server** with DRF permission classes (`HasRole`, `IsSchoolAdmin`, or your own `HasRole` subclass). Hiding a link in the UI is not security.
- **401 vs 403:** the API answers **401** when the user is not signed in (or the session expired) and **403** when they are signed in but not allowed. A 401 is handled globally: the app clears its cache and returns to `/login?next=<page>`, so don't handle it yourself. A 403 is yours to handle: show a "you don't have access" message.
- **This handling already exists** in `frontend/app/providers.tsx` (the TanStack Query caches' `onError`, plus a retry policy that never retries a 4xx). Use `apiFetch` with `useQuery`/`useMutation` and you get it; don't add your own 401 redirect or a second `QueryClientProvider`.
- **Audit log:** record changes to important records with `record_audit()`. Never put passwords in it.
- **Shared contract:** `GET /api/auth/me/` returns the signed-in user (`id`, `email`, `full_name`, `role`, `preferred_language`, `school`). On the frontend use `useMe()`.
- **Never commit** `.env`, passwords, API keys or the planning PDFs.

## 7a. Academic data: use the helpers

Admin owns years, terms, grades, sections, subjects, the curriculum, teacher allocation, student records and enrolment. Your module reads them **only through these helpers**.

- **The rule:** don't query the `academics` or `students` tables yourself for these questions. If you need a new question answered, ask the Admin owner to add a helper.
- Every helper filters by school. Where a helper takes `year`, leaving it out means the school's **current year**. With no current year you get an empty list, `None`, `False` or `0`, never an error.
- "Today" is the server's date in Myanmar time (`timezone.localdate()`, `Asia/Yangon`).

**`apps.academics.selectors`**

| Helper | Returns |
|---|---|
| `current_academic_year(school)` | The year marked current, or `None`. |
| `current_term(school, on_date=None)` | The current year's term that contains `on_date` (default: today). `None` between terms, outside the year, or with no current year. |
| `terms_for_year(school, year=None)` | The year's terms, by start date. A year may have no terms. |
| `teacher_assignments(user, year=None)` | What `user` teaches: one `TeachingAssignment` (section + subject) per row, by section then subject. |
| `sections_for_teacher(user, year=None)` | The teacher's sections (see the teacher rule below), each once. |
| `assignment_for(user, section, subject)` | `user`'s assignment for that subject in that section, or `None`. The section fixes the year. |

```python
from apps.academics.selectors import current_term, teacher_assignments

term = current_term(request.user.school)          # None during a holiday
for a in teacher_assignments(request.user):
    print(a.section.display_name, a.subject.name)  # "Grade 5 A Mathematics"
```

**`apps.students.selectors`**

| Helper | Returns |
|---|---|
| `current_enrollment(student, year=None)` | The student's enrolment in the year, or `None`. Includes one with a leaving date. |
| `students_in_section(section, on_date=None)` | The class list, by roll number (students without one last), then name. Each student has a `roll` attribute. Date rules below. |
| `students_in_grade(grade, year=None, on_date=None)` | Every student of the grade in the year, across its sections, by name. Same date rules. |
| `admission_year(student)` | The year of the student's first enrolment, or `None` if never enrolled. It doesn't read `admission_date`. |
| `teacher_can_see_student(user, student, year=None)` | `True` if the student is enrolled in the year in one of the teacher's sections. Never across schools. |
| `students_for_teacher(user, year=None)` | Exactly the students `teacher_can_see_student` allows, each once, by name. |
| `student_for_user(user)` | The student record linked to a student login, or `None`. |
| `enrolled_student_count(school, year=None)` | Active students enrolled in the year who haven't left. The admin dashboard shows this number. |

```python
from apps.students.selectors import current_enrollment, student_for_user, students_in_section

student = student_for_user(request.user)          # Students and Parents portals
enrolment = current_enrollment(student) if student else None
for s in students_in_section(section, on_date=day):   # attendance for one day
    print(s.roll, s.full_name)
```

**Dates**
- A student is **on roll on a date D** when `start_date ≤ D ≤ end_date`, where an empty `end_date` means the **enrolment's year's end date**. So D must also be inside that year. `end_date` is the **last day at school**, so the student is still on roll that day.
- `students_in_section` / `students_in_grade` **without a date** give the current list: active students who haven't left before today. Start dates are ignored, so a class set up before the year starts is listed in full.
- **With a date**, only the dates decide (`is_active` is ignored), so a past day's list stays the same after a student is deactivated. A date outside the year (before it starts or after it ends) gives an empty list, even for students with no leaving date.
- A student has **one enrolment per year**. If they change section mid-year, the helpers show only the latest section; the audit log has the history.

**The teacher rule**
- A teacher's sections are those where they **teach a subject or are the class teacher**. `sections_for_teacher`, `teacher_can_see_student` and `students_for_teacher` follow this rule. Dates and `is_active` don't matter here, so a teacher can still see a student who left (for marks and history).
- Rights to a **subject** come only from an assignment. **One teacher per subject per section:** a subject in a section has at most one teacher, so `assignment_for` returns that one assignment or `None`. Being the class teacher alone gives no rights to a subject.
- A deactivated teacher keeps their assignments (history isn't rewritten), so the helpers still return them. An inactive teacher can't sign in anyway.
- Faculty examples:
  - one class: `section = get_object_or_404(sections_for_teacher(request.user), pk=section_id)`
  - marks and homework: `assignment_for(request.user, section, subject)`, and answer 404 when it is `None`
  - one student: `teacher_can_see_student(request.user, student)`, and answer 404 when it is `False`
  - a class list: `students_in_section(section)` (not `students_for_teacher`, which mixes all the teacher's sections)

**Finance notes**
- Bill a grade: `students_in_grade(grade, year)` (add `on_date=` for who was on roll on a billing date).
- Admission fee: charge it when `admission_year(student) == year`.
- Pro-rating: use `enrollment.start_date` (a mid-year joiner starts later) and `enrollment.end_date` (the last day at school). Get the enrolment with `current_enrollment(student, year)`.

**Burmese names**
- Years, terms, grades, sections and subjects have an optional `name_my`. The API also sends `display_name_my`, `grade_name_my`, `subject_name_my` and `section_name_my`, which are never blank (each part falls back to the English name).
- **Display rule:** when the UI language is Burmese and the Burmese value isn't blank, show it; otherwise show the English one.
- `section.display_name` is the grade and section name, e.g. "Grade 5 A".

**Building on these tables**
- A model of yours that points at `Term` (or any academic or student table) uses `on_delete=models.PROTECT`, so the admin can't delete a term your records depend on.
- For audited, school-scoped CRUD, you can reuse `AuditedSchoolViewSet` from `apps/schools/api_base.py`. It scopes every view to the user's school, writes the audit log, and turns blocked deletes and database races into `400 {"detail": ...}`. Set `audit_name` and `audit_fields` (add your actions to `AuditAction`), and your own `permission_classes`: the default is `IsSchoolAdmin`.

## 7b. Guardians: use the helpers

Admin owns guardians (`Guardian`), their links to students (`GuardianLink`: relation, "pays the fees", "teachers may contact") and the link from a guardian to a parent login. Your module reads them **only through these helpers** in `apps.students.selectors`.

- **The rule:** don't query the guardian tables yourself. If you need a new question answered, ask the Admin owner to add a helper.
- **`guardians_for` and `fee_payer` carry phones and emails and are for office staff only** (school admin, finance). Never return them, or anything filled in from them, to a teacher, student or parent: not even to a parent of the same child, who would see another guardian's phone. A parent may see their own record from `guardian_for_user`. Teachers use `guardian_contacts`.
- Every helper filters by school (the link's, the guardian's and the student's) and never raises for "nothing found": you get an empty list, `None` or `False`.
- The parent and sibling helpers **include inactive students and students who left**. Each `Student` carries `is_active`, so filter if you need to.

| Helper | Returns | For |
|---|---|---|
| `children_for_parent(user)` | The students linked to the guardian record of a parent login, by name. Empty unless `user` has role `parent` and a guardian record in its school. | Parents |
| `parent_can_see_student(user, student)` | `True` when the student is one of `children_for_parent(user)`. Never across schools. | Parents, Finance |
| `guardian_for_user(user)` | The guardian record linked to a parent login, or `None`. Only while the login's role is `parent`, and only in its school. | Parents, Finance |
| `guardians_for(student)` | The student's guardians, payer first, then by name. Each carries this link's `relation`, `pays_fees` and `teachers_may_contact`. **Contains phone numbers: office staff only.** | Finance, Admin |
| `fee_payer(student)` | The guardian whose link pays the fees, or `None`. A student may have no payer. | Finance |
| `guardian_contacts(student, for_user)` | A list of `GuardianContact` (`guardian_id`, `full_name`, `name_my`, `relation`, `phone`, `email`): the guardians `for_user` may contact, with the phone rule applied (below). | Faculty |
| `siblings(student)` | Other students of the same school who share at least one guardian, each once, by name. The student is left out. | Finance, Parents, Faculty |

**The phone rule** (`guardian_contacts`). Email follows the same rule as phone.

| `for_user` | Gets |
|---|---|
| School admin or finance user of the student's school | Every guardian, with phone and email |
| Faculty user who teaches the student (`teacher_can_see_student`, the teacher rule in §7a, so a student who left counts) | Only guardians whose link is ticked "teachers may contact", with phone and email. Unticked guardians are **invisible** to teachers, names included. |
| Faculty user who doesn't teach the student | `[]` |
| Anyone else (student, parent, even of the same child, super admin, another school, signed out) | `[]` |

`GuardianContact` is a frozen dataclass, not a model, so a view can't reach fields the rule hides.

```python
from django.http import Http404
from django.shortcuts import get_object_or_404
from apps.students.selectors import (
    children_for_parent, fee_payer, guardian_contacts, parent_can_see_student,
)

# Parents: an unlinked child and an unknown id both give the same 404.
student = get_object_or_404(children_for_parent(request.user), pk=child_id)

# Parents or Finance, with a student you already have (e.g. an invoice's student):
if not parent_can_see_student(request.user, invoice.student):
    raise Http404

# Finance: the payer may be missing.
payer = fee_payer(student)
payer_name = payer.full_name if payer else ""

# Faculty: call home, with the phone rule applied.
for c in guardian_contacts(student, request.user):
    print(c.full_name, c.relation, c.phone)
```

**Phone format**
- Phones are always saved as `09` followed by 7 to 9 digits, e.g. `09123456789`.
- `normalize_mm_phone(text)` in `apps/students/phone.py` accepts `09…` or `+959…`, spaces, dashes and Burmese digits, and returns `09…` or `None`. Finance may reuse it for `payer_phone`. Landlines are refused.

**Good to know**
- Siblings are derived from shared guardians; there is no sibling table.
- A parent login whose role is later changed in Users keeps its link to the guardian, but `children_for_parent`, `parent_can_see_student` and `guardian_for_user` then give nothing.
- Demo data: `parent1@demo.zeeqwat.test` (U Tun Tun) has Aung Myat and Su Myat Noe; `parent2@demo.zeeqwat.test` (Daw Mya Mya) has Htet Arkar. Khin Lay (DPS-0020) has no fee payer. `teacher1` gets only U Tun Tun from `guardian_contacts` for Aung Myat; `teacher4` gets `[]`.

## 7c. Staff data: use the helpers

Admin owns staff records (teaching and non-teaching, each with an optional linked login) and staff attendance (one mark per person per day, closed month by month). Your module reads them **only through these helpers**.

- **The rule:** don't query the `staff` tables yourself. If you need a new question answered, ask the Admin owner to add a helper.
- Every helper filters by school. "Today" is the server's date in Myanmar time (`timezone.localdate()`, `Asia/Yangon`).
- **Counts** are a dict `{"present", "late", "absent", "leave", "marked"}`. `marked` is the sum of the other four; days at work = `present + late`.
- A month outside 1–12 raises `ValueError`.
- **A closed month's marks can't change**, by any path, and a closed month can't be reopened in this slice.

**`apps.staff.selectors`**

| Helper | Returns |
|---|---|
| `staff_for_user(user)` | The staff record linked to this login in the login's school, active or not, or `None`. |
| `active_staff(school, on_date=None)` | Active staff employed on `on_date` (default: today), by name. |
| `staff_attendance_month(staff, year, month)` | One person's counts for a **closed** month; `None` while the month is open. |
| `all_staff_attendance_month(school, year, month)` | `[(staff, counts), ...]` for everyone of a **closed** month (employed on at least one day of it, or marked in it; `is_active` ignored), by name, zeros where nothing was marked; `None` while the month is open. |
| `month_is_closed(school, year, month)` | `True` once the admin has closed the month. |
| `closed_months(school)` | `(year, month)` pairs of the closed months, newest first. |
| `attendance_for_staff(staff, start=None, end=None)` | One person's marks (`StaffAttendance`: `date`, `status`, `note`), newest first; `start` and `end` inclusive; open months included. |

```python
from apps.staff.selectors import all_staff_attendance_month

rows = all_staff_attendance_month(school, 2026, 11)   # None while November is open
if rows is not None:
    for staff, counts in rows:
        print(staff.staff_code, counts["present"] + counts["late"], counts["leave"])
```

**Employment dates**
- A person is **employed on a date D** when `joined_on ≤ D ≤ left_on`, where an empty `left_on` means no end. `left_on` is the **last working day**, so the person is still employed that day.
- Leaving and deactivating are separate (as for students). `active_staff(school, on_date=...)` still requires `is_active`, so a person deactivated since isn't in a past day's list. The month counts include people deactivated since.

**Finance note**
- Pay only from `all_staff_attendance_month` (or `staff_attendance_month` for one person). Treat `None` as "not ready": the month isn't closed yet.
- Decide how `leave` is paid until leave types exist.
- Point salary rows at `StaffMember` with `on_delete=models.PROTECT`.
- **A closed month's list can still gain or lose a person, never change one.** It can gain a person with all-zero counts (a record created later with an earlier joined date) or lose one (a record with no marks that was deleted). Existing people's figures never change. Pay only people with `marked > 0`, or snapshot the list when you pay.

**Faculty note**
- **Profile:** today `ProfileView` reads the login (`User`: name, phone, email). Switch it to `staff_for_user(request.user)` for `phone`, `email`, `address` and `joined_on` (and `full_name` / `name_my`, `is_active` if you show them). When it returns `None`, show "Ask the school office to add your staff record".
- **Phone of record:** `StaffMember.phone` is the phone the office and payroll use. A contact correction doesn't update it, so approving one must not be treated as changing the staff phone. Pause `contact_correction` until Admin's office inbox (wave 2), which will update the staff phone through an Admin service.
- **Leave:** an approved leave request (`ReviewRequest(kind="leave")`) doesn't mark attendance. The admin marks `leave` on the day sheet, and payroll counts marks only.
- **Leave page:** bring back the teacher's own attendance list from `attendance_for_staff(staff)`; `checked_in` stays `null`. Label a month "not final yet" until `month_is_closed` is `True`.
- Status values are `present | late | absent | leave`.

**Building on these tables**
- A model of yours that points at `StaffMember` uses `on_delete=models.PROTECT`.
- Phone and address are for school admins, and the person's own Profile; never other teachers, students or parents.
- `staff_with_month_counts` is for the admin screens and isn't part of this contract.

## 7d. School settings: use the helpers

Admin owns the school profile (names, address, phone, email) and the school-wide switches, edited at `/admin/settings`. A school has no settings row until its admin first saves; the helpers then give the defaults.

- **The rule:** read settings **only through these helpers**. Never use `SchoolSettings.objects`, and never `.save()` the row `school_settings()` returns: only the admin screen saves.
- Need a new switch? Ask the Admin owner to add it here, rather than adding a table of your own.
- Each helper call costs one database query. Call `school_settings` / `school_days` once per request and reuse the value, not once per day inside a loop.

**`apps.schools.selectors`**

| Helper | Returns |
|---|---|
| `school_settings(school)` | The saved `SchoolSettings` row, or an **unsaved** one with the defaults. Never `None`, never writes. |
| `school_days(school)` | The teaching weekdays as `date.weekday()` numbers (Monday = 0): `(0, 1, 2, 3, 4)` or `(0, 1, 2, 3, 4, 5)`. It doesn't know about holidays (Events, later): a holiday on a teaching weekday is still listed. |
| `school_profile(school)` | `{"name": {"en", "my"}, "address": {"en", "my"}, "phone", "email"}`. Each Burmese value falls back to the English one. |

```python
from apps.schools.selectors import school_days, school_settings

if school_settings(request.user.school).attendance_mode == "day":
    ...                                   # one register per class per day
if day.weekday() not in school_days(request.user.school):
    ...                                   # no attendance on this day
```

**The switches**
- `attendance_mode` is `day` (once a day) or `period` (per period). It is `day` until the Timetable slice sets `PERIOD_ATTENDANCE_READY = True` in `apps/schools/models.py`: until then the admin screen can't choose `period` (Django admin can, so you can test per-period mode on a dev database).
- `school_week` is `mon_fri` or `mon_sat`. A change applies from now: past records aren't changed, and a report over a past range uses today's week.

**Burmese school name**
- `GET /api/auth/me/` returns `school` as `{id, name, name_my}`. `name_my` is `""` when it isn't set.
- **Display rule** (as in §7a): when the UI language is Burmese and `name_my` isn't blank, show it; otherwise show `name`.

**Finance note**
- `school_profile(school)` has the shape of `letterhead(school)` plus `email`, so the letterhead can switch to it with a one-line change.

## 8. Tests

- Backend: write pytest tests first, in `backend/tests/`.
- Frontend: Vitest for logic in `lib/`; Playwright (`npm run e2e`) for important user flows.
- Run all tests before opening a pull request. The output should have no warnings.

## 9. Git workflow

Full details: [`CONTRIBUTING.md`](../CONTRIBUTING.md).

- Work only on your own branch, `dev/<module>`. Never push to `main`.
- Every day: `git pull origin main` into your branch.
- Every 2–3 days: open a pull request into `main`. It needs 1 teammate approval; merge with **"Create a merge commit"**.
- Commit messages: `<module>: <what changed>`, e.g. `faculty: add attendance form`.

---

## AI prompt (copy everything in the box)

```
You are helping build one module of ZeeQwat, a Private School ERP (university capstone project for private schools in Myanmar). Follow these rules exactly so every module looks and works the same.

STACK
- Frontend: Next.js 16 App Router + TypeScript, Tailwind CSS 4, shadcn/ui, TanStack Query, React Hook Form + Zod, next-intl, Lucide icons.
- Backend: Django 5.2 + Django REST Framework, PostgreSQL. Session cookie + CSRF auth (no JWT).
- The browser only talks to Next.js (localhost:3000), which forwards /api/* to Django (localhost:8000). Django URLs end with a slash.

LAYOUT
- frontend/app/<portal>/ for pages (portals: admin, finance, faculty, students, parents).
- Shared: frontend/components/layout (DashboardLayout, Sidebar, Header), frontend/components/brand (Logo, Brand), frontend/components/ui (shadcn), frontend/lib (api.ts with apiFetch + CSRF, roles.ts, nav.ts), frontend/services (data hooks), frontend/hooks.
- Text: frontend/messages/en.json and my.json. Colours/sizes: frontend/styles/theme.css only.
- Backend: backend/apps/<app>/ (one app per business area), tests in backend/tests/ (pytest).

THEME "PADAUK" (use CSS variables only, never hex in components; Tailwind syntax like bg-(--surface))
--brand-primary #35693a (buttons, links, focus) | --brand-hover #2a5530 | --text-primary/--brand-dark #1f3320 | --text-secondary #52634c | --background #f4f8ea | --surface #ffffff | --active-bg #dfeed1 | --active-text #2a5530 | --hover-bg #e9f1de | --highlight #f3c53c (small yellow accents, text --on-highlight #3b2d00) | --border #d7e2c6 | --input-border #7d8e70.
Status (always with text): success #1d6b3c/#dff2e4, warning #7a4b00/#fdeecb, error #a5281f/#fbe1dd, info #3c4f9a/#e3e8fa, neutral #52634c/#edf1e6.
Sizes: sidebar 256px, header 64px, buttons 40px tall radius 8px, cards radius 12px via rounded-(--card-radius) (not rounded-xl) and padding 24px, body 14px, spacing 4/8/12/16/24/32. Fonts Inter + Noto Sans Myanmar. Light mode, minimal shadows, no gradients.

PAGE LAYOUT
Wrap every portal page in DashboardLayout with the portal's nav (NavItem { key, href, icon, built, subPages? }); unbuilt items show "Soon" and a Coming soon page. Sidebar has the ZeeQwat logo at the top (on phones it moves into a menu sheet, handled by DashboardLayout). Top bar: breadcrumb left; search, notifications, profile menu (with language switch and Log out) right. Shared components: DashboardLayout, Sidebar, Header, Brand, Logo, ComingSoon, the shadcn/ui components in components/ui, and in frontend/components: DataTable (columns render cells; scrolls inside its own box on phones; loading and empty slots; a row gets onRowClick OR a link in a cell with rowFocusable={false}), StatCard (label + number or preformatted text + icon, optional note; value undefined while loading), StatusBadge (user status) and ToneBadge (your own statuses: tone + translated label), FormInput (labelled field; spread register()), Modal (ALWAYS use it, never raw shadcn Dialog; returnFocusTo when the action removes its trigger), SearchBar (debounced 300 ms; Enter or blur applies at once), Pagination (DRF page-number lists; pageSize={DRF_PAGE_SIZE} from lib/api.ts), Loading, EmptyState (empty/no access/error, optional action). useUrlFilters in hooks/use-url-filters.ts keeps list filters and page in the URL (needs a Suspense boundary). ActivationLinkPanel is Admin-only. Import these shared components; never copy ToneBadge/StatusBadge, DataTable, Modal or useUrlFilters into your module. If none fits, ask the Git lead before building your own. Never make your own layout, colours, logo or logout.

TEXT
All visible text in messages/en.json AND messages/my.json (Burmese in Myanmar Unicode, never Zawgyi), via next-intl useTranslations/getTranslations. No hard-coded English. Keep both files' keys identical.

SECURITY AND DATA
Roles: super_admin, school_admin, finance, faculty, student, parent. Every school-owned model has a school FK and every API filters by request.user.school (SchoolScopedMixin); another school's record returns 404. Put the mixin BEFORE the generic view: class MyView(SchoolScopedMixin, generics.ListCreateAPIView). The server sets the school on create/update: in serializers make school read-only (or exclude it), and limit the queryset of every related field (FK/M2M) to request.user.school. Enforce roles on the server with DRF permission classes (HasRole subclasses). The API returns 401 when signed out (already handled globally in frontend/app/providers.tsx, which goes to /login; don't add your own) and 403 when not allowed (show a message). Record important changes with record_audit(); never log passwords. Use GET /api/auth/me/ (useMe() on the frontend) for the current user. Never commit .env or secrets.

TESTS AND GIT
Write tests first (pytest backend, Vitest for frontend logic, Playwright for key flows). Work on my own branch dev/<module>, never main; commit messages "<module>: <what changed>"; open small pull requests into main every 2-3 days.

My module is: <WRITE YOUR MODULE HERE, e.g. Faculty>.
```
