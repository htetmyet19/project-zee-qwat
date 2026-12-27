# Admin Slice 3 (Academic Setup and Student Records) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the school admin academic years and terms, grades, sections, subjects, curriculum, teacher allocation, student records (with an optional linked login) and dated enrolment, with optional Burmese names. Give teammates small read helpers so their modules use real, school-isolated academic data.

**Architecture:**
- Two new Django apps:
  - `backend/apps/academics/`: years, terms, grades, sections, subjects, curriculum, teaching assignments and their selectors.
  - `backend/apps/students/`: student records, enrolment and their selectors.
- CRUD runs through one shared base viewset, `AuditedSchoolViewSet`. It scopes every view to the user's school, writes the audit log, and turns blocked deletes and database races into `400 {"detail": ...}`.
- The frontend adds two admin pages, `/admin/academics` (four tabs) and `/admin/students`. Both reuse Part 2's shared components.
- The work runs as two parallel tracks against the **API contract** below, then one integration task merges them.

**Tech Stack:**
- Backend: Django 5.2 + DRF 3.18, PostgreSQL 17 (partial unique constraints), drf-spectacular. Tests: pytest + pytest-django.
- Frontend: Next.js 16.5.3 App Router, TanStack Query, React Hook Form + Zod 4, next-intl, shadcn/ui `Tabs`. Tests: Vitest and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-academic-setup-design.md`

## Revision 2026-12-27: gaps from Faculty and Finance

Chan (Faculty: attendance, homework, marks) and Sai (Finance: fees per grade and year, admission fees, pro-rating on withdrawal) found gaps while moving their modules onto these tables. The owner decided what joins this slice; the rest is deferred (table in the spec's Non-goals). The changes are folded into the existing tasks:
- **Burmese names:** optional `name_my` on `AcademicYear`, `Term`, `Grade`, `Section` and `Subject`. Read-only Burmese labels (`display_name_my`, `subject_name_my`, `section_name_my`) sit next to the English ones. One display rule for the UI. (Tasks 1–5, 7–10)
- **Terms:** a new `Term` model and `terms/` API, managed from the Years tab; helpers `current_term` and `terms_for_year`. (Tasks 1, 2, 4, 7, 8)
- **Enrolment dates:** `Enrollment.start_date` and a nullable `end_date` (the leaving date), with a default and validation, and a "Mark as left" action. A year's dates can't shrink past its terms or enrolments. (Tasks 2, 5, 6, 7, 10)
- **`Student.admission_date`** and **`Section.room`**, both optional. (Tasks 1, 3, 5, 7–10)
- **New helpers:** `students_in_grade`, `admission_year`, `assignment_for`, `teacher_can_see_student` and `students_for_teacher`; `students_in_section` gains `on_date`. (Tasks 4, 6)
- **Demo data:** Burmese grade, subject and term names, three terms, enrolment start dates, admission dates and rooms. (Task 6)
- **Consistency fixes found while revising:**
  - Tasks 6 and 11 now follow the controller ruling on the E2E Test School: it is seeded with one current year, and the e2e flow signs in as its admin.
  - The new academic audit field names get labels on the audit page.
  - The Git section reflects that PR #6 is merged.
- **Revision: pre-flight fixes (2026-12-27).** Applied the pre-flight review (`.superpowers/sdd/2026-12-27-academic-setup/preflight-review.md`):
  - I-1 scoped serializers survive schema generation (empty querysets without a request; schema guard on `StudentViewSet`)
  - I-2 `class_teacher_is_active` / `teacher_is_active` in the contract, an unchanged inactive teacher may be re-sent on PATCH, and the "Teacher inactive" badge in Task 9
  - I-3 the student `enrollment` field falls back to a query; actions call `get_object()` before validating the body
  - I-4 `ReferencePagination` on curriculum and teaching assignments, with a 25-row test
  - I-5 `integrity_messages` on years, grades, sections and subjects
  - I-6 the active-student check runs on create only; modals show unknown-field errors at form level
  - I-7 a section's `academic_year` and `grade` are read-only after create
  - plus the cheap minors (ordering, `roll_no ≥ 1`, `status` validation, `grade_name_my`, audit-format files in Task 7, stronger asserts, display-rule carve-out, "commit after step X" notes, known limitations). No task was split or renumbered.

## Global Constraints

The "Rules added during Part 1" block at the start of Part 2 in `docs/superpowers/plans/2026-12-26-admin-foundation.md` also binds this plan.

**Git and parallel tracks**
- Part 2 (User Management, PR #6) is merged into `main` (merge commit `5397fb1`), and `dev/admin` is level with `origin/main`.
- Before the tracks start, the controller commits this spec and plan on `dev/admin` (one docs commit). **Both track branches start from that docs commit on `dev/admin`**, not from `origin/main` (which still has the old spec). Task 11 merges back into the same `dev/admin`.
- **Track A (backend, Tasks 1→2→3→4→5→6, sequential):**
  - branch `admin/academics-backend`, in its own git worktree
  - touches only `backend/` and `docs/team-guide.md`
- **Track B (frontend, Tasks 7→8→9→10, sequential):**
  - branch `admin/academics-frontend`, in its own git worktree
  - touches only `frontend/` and `docs/i18n.md`
  - builds against the **API contract** section, never against Track A's code
- **Both tracks start together.**
- **Task 11** merges both into `dev/admin`, runs the e2e suite, and opens PR 3 (`dev/admin` → `main`).
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Backend**
- Authentication is Django sessions + CSRF only.
  - Signed out = **401** (`SessionAuthentication401`).
  - Signed in with the wrong role = **403**. Every new endpoint uses `IsSchoolAdmin`.
- Every new model has a `school` foreign key (`on_delete=PROTECT`).
- **Views**
  - Every view puts `SchoolScopedMixin` first in its MRO, directly or through `AuditedSchoolViewSet`.
  - Another school's ids → **404** on every detail route.
- **Serializers**
  - Leave `school` out of `fields`.
  - Scope **every** related-field queryset to `request.user.school`.
  - Set `validators = []` in `Meta`. Uniqueness checks live in `validate()`, with the exact messages from the contract.
- **Audit:** every create, update and delete goes through `record_audit`.
  - `changes` must be JSON-safe: foreign keys as ids, dates as ISO strings through `DjangoJSONEncoder`.
  - Never include passwords.
  - An update that changes nothing writes no entry.
- **Deletes:** `on_delete=PROTECT` wherever history depends on a row. A blocked delete returns `400 {"detail": ..., "used_by": {...}}`. It deletes nothing and writes no audit entry.
- **Schema:** `tests/test_models.py` runs `manage.py spectacular --fail-on-warn`. Annotate APIViews, custom actions and `SerializerMethodField`s with `extend_schema` / `extend_schema_field` so it keeps passing.
- **Schema generation:** drf-spectacular builds serializers with no request, or with an anonymous user. Nothing may read `request.user.school` unguarded in a serializer `__init__` or a `get_queryset` (see `SchoolScopedSerializer` in Task 2 and the `StudentViewSet` guard in Task 5).
- **Known limitations** (stated, not fixed in this slice): a few rare races stay unguarded. These are a year's dates shrinking while a term or enrolment is created, a curriculum PUT racing a new teacher assignment (or two PUTs adding the same subject), two different accounts linked to one student at once, and deleting a year while it's being set current. Reference lists stop at 200 rows. DRF's own default messages ("This field is required.", invalid id, too long) stay in English on the Burmese UI, as in Part 2.
- **Running backend commands:** from `backend/`, use `.venv/Scripts/python -m pytest` and `.venv/Scripts/python manage.py makemigrations <app>`. Commit the generated migrations.

**Frontend**
- **Colours** come only from the variables in `frontend/styles/theme.css`. No raw hex values.
- **Sizes:** buttons 40 px tall; cards use 12 px radius via `rounded-(--card-radius)` with 24 px padding; body text 14 px.
- **Text:** all visible text goes in BOTH `messages/en.json` and `messages/my.json`.
  - Burmese must be natural, professional, Myanmar Unicode only, in the `-ပါသည်` / `-ပါ` register.
  - New terms go in the `docs/i18n.md` glossary and on its "Please check" list.
  - The parity and no-Zawgyi tests must pass.
- **Phones:** new pages work at 390 px wide.
  - No page-level horizontal scroll.
  - Tables, the tab list and the curriculum grid scroll inside their own containers.
- **Shared components:** reuse Part 2's `DataTable`, `SearchBar`, `Pagination`, `StatusBadge`/`ToneBadge`, `Modal`, `FormInput`, `Loading`, `EmptyState` and `StatCard`, plus `apiErrorToFieldErrors` from `lib/user-form.ts`. Never re-create them.
  - Part 2 may have been built slightly differently from its plan. Before using a Part 2 file, read the merged version and adapt names and props, without changing behaviour.

**Running servers and e2e**
- The dev servers (Django :8000, Next.js :3000) run for the user. Implementers never start or stop them.
- E2E must be **lockout-safe**:
  - every sign-in uses the right password on the first try
  - no wrong-password attempts on demo accounts
- E2E must leave the demo data as it found it: restore the current year and delete the records it created.

## Review Focus

1. **Two admins (or a double-click) set different years current at the same moment.**
   - Expected: exactly one year stays current, and neither request returns 500.
   - The partial unique constraint is the backstop, and `set_current_year` locks the school row so the two requests run one after the other.
   - Tests: Task 1 `test_only_one_current_year_per_school`; Task 2 `test_set_current_locks_the_school_row`.
2. **An id from another school, or of the wrong kind, in a related field** (teacher, class teacher, section, subject, student, linked account, a term's year).
   - Expected: 400, nothing saved.
   - Tests: Task 2 `test_term_rejects_other_school_year`; Task 3 `test_class_teacher_must_be_active_faculty_of_this_school`; Task 4 `test_teacher_must_be_active_faculty_of_this_school`; Task 5 `test_link_requires_student_account_of_this_school` and `test_enrolment_rejects_other_school_student_or_section`.
3. **The same student enrolled twice in one year by two requests that both pass validation.**
   - Expected: one enrolment, and the second request gets `400 {"detail": "This student is already enrolled in this year."}`, not 500.
   - Test: Task 5 `test_duplicate_enrolment_race_returns_400_detail`.
4. **One login linked to two students**, either one after the other or racing.
   - Expected: 400 "already linked"; the second student stays unlinked.
   - Tests: Task 5 `test_one_account_cannot_link_to_two_students` and `test_database_rejects_second_link`.
5. **Deleting a year (or grade, section, subject, student) that other records use.**
   - Expected: 400 saying what uses it; the row is kept; no audit entry.
   - Deleting the current year is refused.
   - Tests: Task 2 `test_delete_used_year_is_blocked_and_not_audited` and `test_current_year_cannot_be_deleted`; Task 5 `test_delete_enrolled_student_is_blocked`.
6. **Two requests add overlapping terms to one year at the same moment** (added in the 2026-12-27 revision).
   - Expected: one term saved; the other gets `400 {"detail": "This term overlaps another term in this year."}`, not 500 and not two overlapping terms.
   - There's no database constraint for overlap, so `TermViewSet` locks the year row and checks again before saving.
   - Test: Task 2 `test_term_overlap_race_is_rechecked_under_the_year_lock`.
7. **A teammate asks for a class list on a date** before the year starts, on a student's leaving day, or after a student was deactivated (added in the 2026-12-27 revision).
   - Expected: before the year → empty; on the leaving day → still listed; after deactivation → still listed on dates they were on roll. Without a date, a class set up before the year starts is listed in full.
   - Test: Task 6 `test_students_in_section_current_list_and_on_date`.

## API contract (both tracks build against this)

**Conventions**
- Everything is under `/api/admin/`, school admins only.
- Updates are **PATCH**; there is no PUT, except `curriculum/`.
- Delete returns **204**.
- **Lists:** DRF envelope `{count, next, previous, results}`.
  - Reference lists (years, terms, grades, sections, subjects, curriculum, teaching assignments) use page size **200**, so the screens can read one page.
  - Students and enrolments use the default page size **20** and accept `?page=`.
  - `teacher-options/` and `students/account-options/` are **plain arrays**, not paginated.
- **Errors:**
  - field errors: `400 {"<field>": ["<msg>"]}`
  - business rules and database races: `400 {"detail": "<msg>"}`
  - blocked delete: `400 {"detail": "Can't delete this <verbose name>. It is still used by: <plural> (<n>), ...", "used_by": {"<model>": n}}`
    - `<model>` is one of `term`, `section`, `curriculumentry`, `teachingassignment`, `enrollment`, listed in that order. A model outside these five (a later module that PROTECT-references a term, say) is appended after them, sorted by verbose name; the frontend shows its raw key.
    - Example: `{"detail": "Can't delete this academic year. It is still used by: sections (2).", "used_by": {"section": 2}}`
  - non-integer filter value: `400 {"<param>": ["Enter a whole number."]}`
- Dates are `"YYYY-MM-DD"`. Year names use an en dash: `"2026–2027"`.

**Burmese names (revision 2026-12-27)**
- `name_my` exists on years, terms, grades, sections and subjects (students already had it).
  - Optional on create; omitted means `""`. It may be `""` and is never `null`. Leading and trailing spaces are trimmed (DRF default). Not unique.
  - Max lengths: year 40, term 100, grade 100, section 40, subject 150 (student stays 150).
- Read-only Burmese labels are **never blank**: each part uses its `name_my`, or its `name` when `name_my` is blank.
  - `display_name_my` (sections) = `f"{grade.name_my or grade.name} {section.name_my or section.name}"`, e.g. `"ပဉ္စမတန်း A"`.
  - `grade_name_my` (sections) = `grade.name_my or grade.name`.
  - `subject_name_my` = `subject.name_my or subject.name`.
  - `section_name_my` = the section's `display_name_my`.
- **Display rule** (both tracks, and teammates): show the Burmese value when the UI language is `my` and the value isn't blank; otherwise show the English one. Track B implements it once as `localName` (Task 7). One exception: a management table or form for the record itself (e.g. the subject list) may show both names side by side.

**Enrolment dates (revision 2026-12-27)**
- `start_date` is required in the model. On create it may be omitted; the default is **today if today is inside the section's year, otherwise the year's start date** (server date, `Asia/Yangon`).
- `end_date` is the last day at school, or `null`. A future date is allowed. PATCH `{"end_date": null}` clears it.
- Checks, in this order, after the existing enrolment checks (PATCH uses the stored value for any date it doesn't send):
  1. `start_date` inside the year (`year.start_date ≤ start_date ≤ year.end_date`), else `start_date`: `outsideYear`
  2. `end_date`, when set, ≤ `year.end_date`, else `end_date`: `outsideYear`
  3. `end_date`, when set, ≥ `start_date`, else `end_date`: `leftBeforeStart` (same-day leaving is allowed)
- **On roll on date D** means `start_date ≤ D` and (`end_date` is null or `end_date ≥ D`).
- Admin lists (`students/`, `enrollments/`) show every enrolment of the year, including students who left. Only the class-list helpers without a date (`students_in_section`, `students_in_grade`), `enrolled_student_count` and the dashboard leave them out (see Task 6).
- Setting `end_date` doesn't change `Student.is_active`.

**Term rules (revision 2026-12-27)**
- Checks, in this order; the first failure is returned:
  1. `end_date` after `start_date`, else `end_date`: `endBeforeStart`
  2. `start_date` inside the year, else `start_date`: `outsideYear`; then `end_date` inside the year, else `end_date`: `outsideYear`
  3. name unique in the year, else `name`: `termNameTaken`
  4. no overlap with another term of the year (excluding itself), else `start_date`: `termOverlap`. Two terms overlap when `a.start_date ≤ b.end_date` and `b.start_date ≤ a.end_date`, so a term may start the day after another ends, but not on its last day.
- `academic_year` is writable on create and read-only on PATCH (sent values are ignored).
- **A year's dates** (PATCH `start_date` / `end_date`) can't change so that any of its terms, or any of its enrolments' `start_date` / `end_date`, falls outside them: `400 {"detail": "Some terms or enrolments fall outside these dates. Change them first."}`. Nothing is saved.

**Endpoints**

| Endpoint | Fields / body | Notes |
|---|---|---|
| `academic-years/` CRUD | `{id, name, name_my, start_date, end_date, is_current}`; writable: `name, name_my, start_date, end_date` | Order `-start_date`. `is_current` is read-only; it changes only through `set-current`. A date change is checked against the year's terms and enrolments (see Term rules). |
| `POST academic-years/{id}/set-current/` | no body → 200 year | Unsets the school's other years. Already current → 200, no audit entry. |
| `terms/?academic_year=` CRUD | `{id, academic_year, name, name_my, start_date, end_date}`; create: `academic_year, name, name_my, start_date, end_date`; PATCH: `name, name_my, start_date, end_date` | Reference list (page size 200). Order `start_date`. Rules under "Term rules". A year may have no terms. |
| `grades/` CRUD | `{id, name, name_my, order}` | Order `order, name`. |
| `sections/?academic_year=&grade=` CRUD | `{id, academic_year, grade, name, name_my, room, class_teacher, grade_name, grade_name_my, class_teacher_name, class_teacher_is_active, display_name, display_name_my}`; create: `academic_year, grade, name, name_my, room, class_teacher` (id or null); PATCH: `name, name_my, room, class_teacher` | Order by grade order, grade name, then section name. `display_name` = `"Grade 5 A"`. `room` is optional text, at most 30 characters, default `""`. `academic_year` and `grade` are read-only after create (sent values are ignored), so enrolments and assignments keep matching their section's year and grade. `class_teacher` must be an active (`is_active`) faculty user of this school, except that a PATCH may re-send the section's current class teacher unchanged even if that teacher is now inactive. `class_teacher_is_active` is `null` with no class teacher, else the teacher's `is_active`. |
| `subjects/` CRUD | `{id, name, name_my, code}` (`code` may be `""`) | Order `name`. |
| `GET curriculum/?academic_year=&grade=` | rows `{id, academic_year, grade, subject, subject_name, subject_name_my}` | Reference list (page size 200). Order by grade order, then subject name. |
| `PUT curriculum/` | `{academic_year, grade, subjects: [ids]}` → 200 `{academic_year, grade, subjects: [sorted ids]}` | Replaces the set. |
| `teaching-assignments/?academic_year=&section=&teacher=` CRUD | `{id, academic_year, section, subject, teacher, section_name, section_name_my, subject_name, subject_name_my, teacher_name, teacher_is_active}`; writable: `section, subject, teacher` | Reference list (page size 200). `academic_year` is read-only, taken from the section. Order `order_by("section", "subject__name")` (the FK uses Section's model ordering). `teacher` must be active faculty of this school, except that a PATCH may re-send the assignment's current teacher unchanged. `teacher_is_active` is the teacher's `is_active`. |
| `GET teacher-options/` | `[{id, full_name, email}]` | Active faculty of this school, ordered by `full_name`. |
| `students/?search=&grade=&section=&academic_year=&status=&page=` CRUD | `{id, admission_no, full_name, name_my, date_of_birth, gender, admission_date, is_active, user, enrollment}`; writable: `admission_no, full_name, name_my, date_of_birth, gender, admission_date, is_active` | Details below the table. |
| `POST students/{id}/link-account/` | `{user}` → 200 student | |
| `POST students/{id}/unlink-account/` | no body → 200 student | |
| `GET students/account-options/` | `[{id, full_name, email}]` | Active student-role users of this school that aren't linked to a student, ordered by `full_name`, then `email`. `link-account` accepts only these (an inactive account → 400 on `user`). |
| `enrollments/?academic_year=&section=` CRUD | `{id, academic_year, section, student, roll_no, start_date, end_date, section_name, section_name_my, student_name}`; create: `section, student, roll_no` (int ≥ 1 or null; 0 → 400 on `roll_no`), `start_date` (optional, default above), `end_date` (optional, date or null); PATCH: `section, roll_no, start_date, end_date` | `academic_year` is read-only, taken from the section; `student` is read-only on PATCH. Order `order_by("section", F("roll_no").asc(nulls_last=True), "student__full_name")`. Date rules under "Enrolment dates". "Mark as left" is a PATCH of `end_date`. The "student is active" check (`studentInactive`) runs on create only, so a deactivated student's enrolment can still be edited or marked as left. |
| `GET dashboard/summary/` (Part 2) | `{students, teachers, staff}` | **Changes here:** `students` = active student records enrolled in the current year who haven't left (`end_date` null or ≥ today); 0 if no current year. |

**Students endpoint details**
- `gender` is `male`, `female` or `other`.
- `admission_date` is a date or null (optional, no other rule).
- `user` is `{id, email, full_name}` or null.
- `enrollment` is `{id, academic_year, section, section_name, section_name_my, grade, roll_no, start_date, end_date}` or null. It is the student's enrolment in `?academic_year=` (default: the current year), on list and detail, including one with an `end_date`.
- Filters:
  - `search`: icontains on admission number, full name or Burmese name
  - `grade` and `section`: enrolled in that grade or section in the selected year
  - `status`: `active` or `inactive`; any other value → `400 {"status": ["Choose one of: active, inactive."]}`
  - `academic_year`: an id from this school; another school's id (or an unknown id) gives an empty list, not the current year
- Order: `full_name`, then `admission_no`.

**Exact messages.** The frontend maps each one to the key `admin.academics.messages.<key>` (Task 7).

| Message | Returned as | Key |
|---|---|---|
| An academic year with this name already exists. | `name` / `detail` (race) | `yearNameTaken` |
| End date must be after the start date. | `end_date` (years and terms) | `endBeforeStart` |
| Some terms or enrolments fall outside these dates. Change them first. | `detail` (year PATCH) | `yearDatesExcludeRecords` |
| Dates must be inside the academic year. | `start_date` / `end_date` (terms and enrolments) | `outsideYear` |
| This year already has a term with this name. | `name` / `detail` (race) | `termNameTaken` |
| This term overlaps another term in this year. | `start_date` / `detail` (race) | `termOverlap` |
| The leaving date can't be before the start date. | `end_date` / `detail` (database check) | `leftBeforeStart` |
| You can't delete the current academic year. | `detail` | `deleteCurrentYear` |
| A grade with this name already exists. | `name` / `detail` | `gradeNameTaken` |
| This grade already has a section with this name in this year. | `name` / `detail` | `sectionNameTaken` |
| A subject with this name already exists. | `name` / `detail` | `subjectNameTaken` |
| A subject with this code already exists. | `code` / `detail` | `subjectCodeTaken` |
| Remove the teacher assignments for the removed subjects first. | `detail` | `curriculumHasTeachers` |
| This subject isn't in this grade's curriculum for this year. | `subject` | `notInCurriculum` |
| This subject already has a teacher in this section. | `subject` / `detail` | `subjectHasTeacher` |
| A student with this admission number already exists. | `admission_no` / `detail` | `admissionNoTaken` |
| Date of birth can't be in the future. | `date_of_birth` | `dobInFuture` |
| This account is already linked to another student. | `detail` | `accountTaken` |
| Unlink the current account first. | `detail` | `unlinkFirst` |
| This student has no linked account. | `detail` | `noAccount` |
| This student is already enrolled in this year. | `student` / `detail` | `alreadyEnrolled` |
| This roll number is already used in this section. | `roll_no` / `detail` | `rollNoTaken` |
| Choose a section in the same academic year. | `section` | `sectionOtherYear` |
| Activate this student before enrolling them. | `student` | `studentInactive` |

**Audit action values.** Track A adds them all to `AuditAction` in Task 2. Track B adds a label for each in Task 7.
- `academic_year.created|updated|deleted|set_current`
- `term.created|updated|deleted`
- `grade.created|updated|deleted`
- `section.created|updated|deleted`
- `subject.created|updated|deleted`
- `curriculum.updated`
- `teaching_assignment.created|updated|deleted`
- `student.created|updated|deleted|account_linked|account_unlinked`
- `enrollment.created|updated|deleted`

**Audit `changes` keys** (each viewset's `audit_fields`; Track B labels every key in Task 7):
- years: `name, name_my, start_date, end_date` (`is_current` through `set_current`)
- terms: `academic_year, name, name_my, start_date, end_date`
- grades: `name, name_my, order`
- sections: `academic_year, grade, name, name_my, room, class_teacher`
- subjects: `name, name_my, code`
- curriculum: `academic_year, subjects`. The one exception to "FKs as ids": both hold names (`[year.name, year.name]`, sorted subject names), because the target is the grade and ids alone wouldn't say which subjects changed.
- teaching assignments: `academic_year, section, subject, teacher`
- students: `admission_no, full_name, name_my, date_of_birth, gender, admission_date, is_active`; links: `user` (as the email, like the existing link audit)
- enrolments: `academic_year, section, student, roll_no, start_date, end_date`

---

## Controller rulings (2026-12-27, binding for every task)

- **Planner decisions accepted as written:**
  - `is_current` changes only via set-current
  - "active teacher" means `is_active` (pending teachers can be assigned)
  - the extra `teacher-options/` and `students/account-options/` endpoints
  - enrolments and assignments take their year from the section
  - reference lists use page size 200
  - removing a curriculum subject is refused while it has teacher assignments
- **E2E must not change the shared demo school's current year.** `seed_demo` adds a third school, "E2E Test School" (code `e2e`), with admin `admin@e2e.zeeqwat.test` / `DEMO_PASSWORD` and one faculty and one student account. Every mutating e2e flow in Task 11 signs in as that admin. Demo Private School stays untouched for the people using it. Task 6 seeds the school; Task 11 uses it. Update the seed idempotency counts accordingly.
- **Deactivated teachers keep their assignments** (history isn't rewritten), with two consequences:
  - The Teacher allocation tab shows a warning badge, "Teacher inactive", on any assignment or class-teacher slot whose teacher is inactive, so the admin can reassign.
  - The teacher pickers (`teacher-options/`) list active teachers only. The selectors still return such assignments; the Faculty portal can't be reached by an inactive teacher anyway.

## File Structure

```
backend/apps/schools/api_base.py         RuleError, RuleErrorMixin, ReferencePagination, int_param,
                                         SchoolScopedSerializer, protected_detail, AuditedSchoolViewSet
backend/apps/academics/                  models (incl. Term), admin, serializers, services (set_current_year,
                                         set_curriculum, dates_exclude_records, term_overlaps),
                                         api (viewsets + CurriculumView + TeacherOptionsView), selectors
backend/apps/students/                   models, admin, serializers, services (link/unlink), api, selectors
backend/apps/accounts/management/commands/_demo_academics.py   seed_academics() used by seed_demo
backend/tests/academic_factories.py      make_year, make_term, make_grade, make_section, make_subject,
                                         add_curriculum, assign, make_student, enrol
frontend/types/api.ts                    + academic types
frontend/services/academics.ts           list hooks (incl. useTerms), useSaveRecord, useDeleteRecord, curriculum, options
frontend/services/students.ts            students list/detail, link/unlink, account options
frontend/lib/academic-forms.ts           Zod schemas for every form (incl. termSchema, leaveSchema)
frontend/lib/academic-helpers.ts         defaultYearId, setupStep, academicMessageKey, usedByEntries,
                                         allocationRows, toggleId, listQueryString, localName,
                                         defaultEnrolmentStart
frontend/components/academics/           YearSelect, SetupEmptyState, DeleteRecordModal (also used by /admin/students)
frontend/app/admin/academics/            page (tabs) + one file per tab + form modals + TermsModal
frontend/app/admin/students/             page + StudentFormModal, EnrolModal, LeaveSchoolModal, LinkAccountModal
frontend/e2e/academic-setup.spec.ts      setup flow, phone check, isolation
```

Test factories (`tests/academic_factories.py`, imported like Part 2's `helpers`, e.g. `from academic_factories import make_year`):
- `make_year(school, name="2026–2027", start=date(2026, 6, 1), end=date(2027, 3, 31), is_current=True, name_my="")`
- `make_term(year, name="Term 1", start=date(2026, 6, 1), end=date(2026, 9, 30), name_my="")`
- `make_grade(school, name="Grade 5", order=5, name_my="")`
- `make_section(year, grade, name="A", class_teacher=None, name_my="", room="")`
- `make_subject(school, name="Mathematics", code="MAT", name_my="")`
- `add_curriculum(year, grade, *subjects)`
- `assign(section, subject, teacher)`: added in Task 4
- `make_student(school, admission_no="DPS-0001", full_name="Aung Myat", is_active=True, user=None, admission_date=None)`: added in Task 5
- `enrol(student, section, roll_no=None, start_date=None, end_date=None)`: added in Task 5. `start_date=None` means the year's start date (not the API's "today" default), so tests don't depend on the real date.

Each factory takes `school` from its parent where it has one. Factories write straight to the database and skip the API's checks.

---

# Track A: Backend (branch `admin/academics-backend`)

### Task 1: Academic models and constraints

**Files:**
- Create: `backend/apps/academics/{__init__,apps,models,admin}.py` and `migrations/0001_initial.py` (generated)
- Modify: `backend/config/settings.py` (add `"apps.academics"` to `INSTALLED_APPS`)
- Test: `backend/tests/test_academic_models.py`, `backend/tests/academic_factories.py`

**Interfaces:**
- Consumes: `School`; `User` and `Role`.
- Produces these models. Every model has a `school` FK with `PROTECT`, and every other FK below uses `PROTECT` too.
  - The `school` related names are `academic_years`, `terms`, `grades`, `sections`, `subjects`, `curriculum_entries` and `teaching_assignments`. Task 5 adds `students` and `enrollments`.
  - Every `name_my` below is `CharField(blank=True, default="")`, not unique.
  - `AcademicYear(school, name: Char(20), name_my: Char(40), start_date, end_date, is_current: bool=False)`
    - ordering `["-start_date"]`; `verbose_name = "academic year"`
    - constraints:
      - `academic_year_name_unique` on `(school, name)`
      - `one_current_year_per_school`: `UniqueConstraint(fields=["school"], condition=Q(is_current=True))`
      - `academic_year_start_before_end`: `CheckConstraint(condition=Q(start_date__lt=F("end_date")))`
  - `Term(school, academic_year→"terms", name: Char(50), name_my: Char(100), start_date, end_date)`
    - ordering `["start_date"]`
    - constraints:
      - `term_name_unique_in_year` on `(academic_year, name)`
      - `term_start_before_end`: `CheckConstraint(condition=Q(start_date__lt=F("end_date")))`
    - "inside the year" and "no overlap" can't be database constraints here; Task 2 checks them in the API.
  - `Grade(school, name: Char(50), name_my: Char(100), order: PositiveSmallInteger=0)`
    - ordering `["order", "name"]`
    - constraint `grade_name_unique` on `(school, name)`
  - `Section(school, academic_year→"sections", grade→"sections", name: Char(20), name_my: Char(40), room: Char(30, blank=True, default=""), class_teacher: User null → "class_sections")`
    - ordering `["grade__order", "grade__name", "name"]`
    - constraint `section_unique_in_year` on `(academic_year, grade, name)`
    - property `display_name -> str`: `f"{grade.name} {name}"`
    - property `display_name_my -> str`: `f"{grade.name_my or grade.name} {name_my or name}"`
  - `Subject(school, name: Char(100), name_my: Char(150), code: Char(20, blank=True))`
    - ordering `["name"]`
    - constraints:
      - `subject_name_unique` on `(school, name)`
      - `subject_code_unique` on `(school, code)` with `condition=~Q(code="")`
  - `CurriculumEntry(school, academic_year→"curriculum", grade→"curriculum", subject→"curriculum")`
    - `verbose_name_plural = "curriculum entries"`
    - constraint `curriculum_entry_unique` on `(academic_year, grade, subject)`
  - `TeachingAssignment(school, academic_year→"teaching_assignments", section→"teaching_assignments", subject→"teaching_assignments", teacher: User → "teaching_assignments")`
    - constraint `one_teacher_per_section_subject` on `(section, subject)`
  - All seven models are registered in Django admin with `list_filter = ["school"]`.
  - The factories listed under File Structure (all except `assign`, `make_student` and `enrol`).

- [ ] **Step 1: Write the failing tests.**

```python
def test_only_one_current_year_per_school(school, other_school):
    make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=True)
    make_year(other_school, is_current=True)            # each school has its own current year
    with pytest.raises(IntegrityError):
        make_year(school, is_current=True)

def test_year_must_start_before_it_ends(school):
    with pytest.raises(IntegrityError):
        make_year(school, start=date(2027, 3, 31), end=date(2026, 6, 1))

def test_grade_and_subject_names_are_unique_per_school_only(school, other_school):
    make_grade(school); make_grade(other_school); make_subject(school); make_subject(other_school)
    with pytest.raises(IntegrityError):
        make_grade(school)

def test_subject_code_unique_only_when_set(school):
    make_subject(school, "Art", ""); make_subject(school, "Music", ""); make_subject(school)
    with pytest.raises(IntegrityError):
        make_subject(school, "Maths 2", "MAT")

def test_section_name_unique_per_year_and_grade(school):
    year, grade = make_year(school), make_grade(school)
    make_section(year, grade, "A"); make_section(year, make_grade(school, "Grade 6", 6), "A")
    with pytest.raises(IntegrityError):
        make_section(year, grade, "A")

def test_one_teacher_per_section_subject(school, make_user):
    year, grade, subject = make_year(school), make_grade(school), make_subject(school)
    section = make_section(year, grade)
    TeachingAssignment.objects.create(school=school, academic_year=year, section=section, subject=subject, teacher=make_user("t1@demo.test"))
    with pytest.raises(IntegrityError):
        TeachingAssignment.objects.create(school=school, academic_year=year, section=section, subject=subject, teacher=make_user("t2@demo.test"))

def test_used_year_grade_and_subject_are_protected(school):
    year, grade, subject = make_year(school), make_grade(school), make_subject(school)
    make_section(year, grade); add_curriculum(year, grade, subject)
    for obj in (year, grade, subject):
        with pytest.raises(ProtectedError):
            obj.delete()

def test_section_display_name(school):
    assert make_section(make_year(school), make_grade(school)).display_name == "Grade 5 A"

def test_section_display_name_my_falls_back_per_part(school):
    year = make_year(school)
    plain = make_section(year, make_grade(school))
    burmese = make_section(year, make_grade(school, "Grade 6", 6, name_my="ဆဋ္ဌမတန်း"), "B")
    assert plain.display_name_my == "Grade 5 A"
    assert (burmese.display_name, burmese.display_name_my) == ("Grade 6 B", "ဆဋ္ဌမတန်း B")

def test_new_optional_fields_default_blank_in_the_model(school):
    year = AcademicYear.objects.create(school=school, name="2026–2027", start_date=date(2026, 6, 1), end_date=date(2027, 3, 31))
    grade = Grade.objects.create(school=school, name="Grade 5", order=5)
    section = Section.objects.create(school=school, academic_year=year, grade=grade, name="A")
    subject = Subject.objects.create(school=school, name="Art")
    assert (year.name_my, grade.name_my, section.name_my, section.room, subject.name_my) == ("", "", "", "", "")

def test_term_name_unique_per_year_only(school):
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    make_term(year); make_term(prev, start=date(2025, 6, 1), end=date(2025, 9, 30))
    with pytest.raises(IntegrityError):
        make_term(year, start=date(2026, 10, 1), end=date(2026, 12, 31))

def test_term_must_start_before_it_ends(school):
    with pytest.raises(IntegrityError):
        make_term(make_year(school), start=date(2026, 9, 30), end=date(2026, 6, 1))

def test_terms_sort_by_start_and_protect_their_year(school):
    year = make_year(school, is_current=False)
    t2 = make_term(year, "Term 2", date(2026, 10, 1), date(2026, 12, 31)); t1 = make_term(year)
    assert list(year.terms.all()) == [t1, t2]
    with pytest.raises(ProtectedError):
        year.delete()
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_academic_models.py -v`. Expected: ImportError (`apps.academics` doesn't exist).
- [ ] **Step 3: Implement the app, the models and the factories, then run `makemigrations academics`.**
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass, including the existing suite and the `spectacular --fail-on-warn` test.
- [ ] **Step 5: Commit.** `git commit -m "backend: academic year, term, grade, section, subject, curriculum and teaching assignment models"`

---

### Task 2: Audited base viewset, academic years, terms and grades API

**Files:**
- Create: `backend/apps/schools/api_base.py`, `backend/apps/academics/{serializers,services,api}.py`
- Modify: `backend/apps/audit/models.py` (every audit value from the contract; `action` has no `choices`, so there's no migration), `backend/config/urls.py` (register on Part 2's `SimpleRouter` at `api/admin/`; read the merged file first)
- Test: `backend/tests/test_years_grades_api.py`, `backend/tests/test_terms_api.py`

**Interfaces:**
- Consumes: `SchoolScopedMixin`, `IsSchoolAdmin`, `record_audit`, `diff_fields`, `get_client_ip`, `AuditAction`; Task 1 models.
- Produces, in `apps/schools/api_base.py`:
  - `class RuleError(Exception)`: `__init__(self, message: str, extra: dict | None = None)`.
  - `RuleErrorMixin`: overrides `handle_exception` to turn a `RuleError` into `Response({"detail": message, **extra}, status=400)`.
  - `ReferencePagination(PageNumberPagination)`: `page_size = 200`.
  - `int_param(request, name: str) -> int | None`
    - returns None when the parameter is absent or empty
    - raises DRF `ValidationError({name: ["Enter a whole number."]})` for a non-integer
  - `SchoolScopedSerializer(serializers.ModelSerializer)`: in `__init__`, sets `self.fields[name].queryset = qs` for each item of `self.school_querysets(school)`. Subclasses override `school_querysets(self, school) -> dict[str, QuerySet]`.
    - `school = getattr(getattr(self.context.get("request"), "user", None), "school", None)`. Never index `self.context["request"]`.
    - When `school` is None (drf-spectacular builds serializers with no context or an `AnonymousUser`; `extend_schema(request=...)` builds them with no context at all), set every scoped field's queryset to `<its model>.objects.none()` instead of calling `school_querysets`.
    - Fields that are read-only in this instance (e.g. `academic_year` on a term PATCH) are skipped.
    - The logic lives in `SchoolScopedFieldsMixin`; `SchoolScopedSerializer` is `SchoolScopedFieldsMixin` + `ModelSerializer`. The plain body serializers `CurriculumSetSerializer` (Task 3) and `LinkAccountSerializer` (Task 5) use the mixin with `serializers.Serializer`, so `extend_schema(request=...)` can build them with no context.
  - `protected_detail(instance, exc: ProtectedError) -> dict`
    - counts `exc.protected_objects` by `_meta.model_name`
    - `detail` lists each referrer as `verbose_name_plural (n)` in the order `term, section, curriculumentry, teachingassignment, enrollment`; any other model is appended after them, sorted by verbose name
    - shape exactly as in the contract
  - `AuditedSchoolViewSet(SchoolScopedMixin, RuleErrorMixin, viewsets.ModelViewSet)`
    - class attributes:
      - `permission_classes = [IsSchoolAdmin]`
      - `http_method_names = ["get", "post", "patch", "delete", "head", "options"]`
      - `audit_name: str`, e.g. `"grade"`; actions are `f"{audit_name}.created"` and so on
      - `audit_fields: tuple[str, ...]`
      - `integrity_messages: dict[str, str]`: constraint name → contract message
    - `snapshot(instance) -> dict`: `{field: value}` for `audit_fields`, with FKs as ids (`attname`)
    - `before_save(self, serializer) -> None`: a hook called inside the atomic block, before saving, on create and update. The default does nothing. `TermViewSet` uses it to lock the year and re-check overlap.
    - `perform_create` / `perform_update`:
      - wrap in `transaction.atomic()`, call `self.before_save(serializer)`, then `super()` (the mixin saves with the user's school)
      - audit `[None, v]` per field on create, `diff_fields(before, after)` on update (skipped if empty)
      - catch `IntegrityError` **outside** the atomic block, so the savepoint has rolled back. One whose text names a key of `integrity_messages` becomes `RuleError(message)`; any other is re-raised.
    - `perform_destroy`: in `transaction.atomic()`, record `<name>.deleted` with `[v, None]` per field *before* `instance.delete()`. Catch `ProtectedError` outside the atomic block, so the audit entry rolls back, and raise `RuleError(d["detail"], {"used_by": d["used_by"]})`, where `d = protected_detail(instance, exc)`.
- Produces, in `apps/academics`:
  - `set_current_year(*, actor, year: AcademicYear, ip: str | None = None) -> AcademicYear`
    - `transaction.atomic()`; first `School.objects.select_for_update().get(pk=year.school_id)`
    - if the year is already current, return it with no audit
    - otherwise unset the school's other years, set this one, and audit `academic_year.set_current` with `changes={"is_current": [False, True]}`
  - `dates_exclude_records(year: AcademicYear, start: date, end: date) -> bool`: True when any of the year's terms has `start_date < start` or `end_date > end`. Task 5 extends it to enrolments.
  - `term_overlaps(year: AcademicYear, start: date, end: date, exclude_id: int | None = None) -> bool`: True when another term of the year has `start_date <= end` and `end_date >= start`.
  - `AcademicYearSerializer`, `GradeSerializer` (contract fields, including `name_my`; uniqueness and date checks in `validate()`, comparing against `self.instance` on PATCH).
    - On PATCH, when either date changes, `AcademicYearSerializer.validate()` raises `RuleError("Some terms or enrolments fall outside these dates. Change them first.")` if `dates_exclude_records(...)`.
  - `TermSerializer`: contract fields.
    - scoped queryset: `academic_year` to the school; read-only on update (in `__init__`, when `self.instance` is set)
    - `validate()` runs the contract's term checks in order, using the stored values for fields a PATCH doesn't send, and `term_overlaps(..., exclude_id=self.instance.pk if self.instance else None)`
  - `AcademicYearViewSet` (prefix `academic-years`):
    - `ReferencePagination`
    - audit fields: `name, name_my, start_date, end_date`
    - `integrity_messages`: `academic_year_name_unique` → "An academic year with this name already exists."
    - `@action POST set-current/`, annotated `extend_schema(request=None, responses=AcademicYearSerializer)`
    - `perform_destroy` raises `RuleError("You can't delete the current academic year.")` for the current year
  - `TermViewSet` (prefix `terms`):
    - `ReferencePagination`; filter `academic_year` with `int_param`
    - audit name `term`; audit fields `academic_year, name, name_my, start_date, end_date`
    - `integrity_messages`: `term_name_unique_in_year` → `termNameTaken`, `term_start_before_end` → `endBeforeStart` (the contract messages)
    - `before_save`: take the year, start and end from `serializer.validated_data`, falling back to `serializer.instance` for anything a PATCH didn't send. Run `AcademicYear.objects.select_for_update().get(pk=year.pk)`, then `term_overlaps(...)` again (excluding the instance). If it overlaps, raise `RuleError("This term overlaps another term in this year.")`.
  - `GradeViewSet` (prefix `grades`; `ReferencePagination`; audit fields `name, name_my, order`; `integrity_messages`: `grade_name_unique` → "A grade with this name already exists.").

- [ ] **Step 1: Write the failing tests.**

```python
YEARS = "/api/admin/academic-years/"
YEAR = {"name": "2026–2027", "start_date": "2026-06-01", "end_date": "2027-03-31"}

def test_create_year_is_audited_with_json_dates(admin_client, school_admin):
    r = admin_client.post(YEARS, {**YEAR, "is_current": True}, format="json")
    assert r.status_code == 201 and r.data["is_current"] is False          # only set-current sets it
    log = AuditLog.objects.get(action="academic_year.created")
    assert log.actor == school_admin and log.changes["start_date"] == [None, "2026-06-01"]

def test_year_validation_messages(admin_client):
    admin_client.post(YEARS, YEAR, format="json")
    assert admin_client.post(YEARS, YEAR, format="json").data == {"name": ["An academic year with this name already exists."]}
    bad = {**YEAR, "name": "Bad", "end_date": "2026-05-01"}
    assert admin_client.post(YEARS, bad, format="json").data == {"end_date": ["End date must be after the start date."]}

def test_set_current_unsets_previous_and_audits_once(admin_client, school):
    old = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=True)
    new = make_year(school, is_current=False)
    r = admin_client.post(f"{YEARS}{new.id}/set-current/")
    assert r.status_code == 200 and r.data["is_current"] is True
    old.refresh_from_db(); assert old.is_current is False
    admin_client.post(f"{YEARS}{new.id}/set-current/")                     # already current: no-op
    assert AuditLog.objects.filter(action="academic_year.set_current").count() == 1

def test_set_current_locks_the_school_row(admin_client, school):
    year = make_year(school, is_current=False)
    with CaptureQueriesContext(connection) as ctx:
        admin_client.post(f"{YEARS}{year.id}/set-current/")
    assert any("FOR UPDATE" in q["sql"] and "schools_school" in q["sql"] for q in ctx.captured_queries)

def test_delete_used_year_is_blocked_and_not_audited(admin_client, school):
    year = make_year(school, is_current=False)
    make_section(year, make_grade(school)); make_section(year, make_grade(school, "Grade 6", 6))
    r = admin_client.delete(f"{YEARS}{year.id}/")
    assert r.status_code == 400
    assert r.data == {"detail": "Can't delete this academic year. It is still used by: sections (2).", "used_by": {"section": 2}}
    assert AcademicYear.objects.filter(pk=year.pk).exists()
    assert not AuditLog.objects.filter(action="academic_year.deleted").exists()

def test_current_year_cannot_be_deleted(admin_client, school):
    year = make_year(school)
    assert admin_client.delete(f"{YEARS}{year.id}/").data == {"detail": "You can't delete the current academic year."}

def test_unused_year_delete_is_audited(admin_client, school):
    year = make_year(school, is_current=False)
    assert admin_client.delete(f"{YEARS}{year.id}/").status_code == 204
    assert AuditLog.objects.get(action="academic_year.deleted").changes["name"] == ["2026–2027", None]

def test_grades_sorted_and_update_audited_only_on_change(admin_client):
    ids = {n: admin_client.post("/api/admin/grades/", {"name": n, "order": o}, format="json").data["id"]
           for n, o in [("Grade 2", 2), ("KG", 0), ("Grade 1", 1)]}
    assert [g["name"] for g in admin_client.get("/api/admin/grades/").data["results"]] == ["KG", "Grade 1", "Grade 2"]
    admin_client.patch(f"/api/admin/grades/{ids['Grade 2']}/", {"name": "Grade Two"}, format="json")
    admin_client.patch(f"/api/admin/grades/{ids['Grade 2']}/", {"name": "Grade Two"}, format="json")
    assert [l.changes for l in AuditLog.objects.filter(action="grade.updated")] == [{"name": ["Grade 2", "Grade Two"]}]

def test_grade_name_unique_per_school_only(admin_client, other_school):
    make_grade(other_school, "KG", 0)
    assert admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json").status_code == 201
    assert admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json").data == {"name": ["A grade with this name already exists."]}

def test_duplicate_name_race_returns_400_detail(admin_client, school, monkeypatch):
    make_grade(school, "KG", 0)
    monkeypatch.setattr(GradeSerializer, "validate", lambda self, attrs: attrs)   # both requests passed validation
    r = admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "A grade with this name already exists."}

@pytest.mark.parametrize("method,suffix", [("get", ""), ("patch", ""), ("delete", ""), ("post", "set-current/")])
def test_other_school_year_is_404(admin_client, other_school, method, suffix):
    victim = make_year(other_school, is_current=False)
    r = getattr(admin_client, method)(f"{YEARS}{victim.id}/{suffix}", {"name": "Hacked"}, format="json")
    assert r.status_code == 404
    victim.refresh_from_db(); assert (victim.name, victim.is_current) == ("2026–2027", False)

@pytest.mark.parametrize("url", [YEARS, "/api/admin/grades/"])
def test_signed_out_401_and_non_admin_403(api_client, make_user, url):
    assert api_client.get(url).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(url).status_code == 403

def test_name_my_is_optional_and_audited(admin_client):
    r = admin_client.post("/api/admin/grades/", {"name": "KG", "order": 0}, format="json")
    assert r.status_code == 201 and r.data["name_my"] == ""
    admin_client.patch(f"/api/admin/grades/{r.data['id']}/", {"name_my": "သူငယ်တန်း"}, format="json")
    assert AuditLog.objects.get(action="grade.updated").changes == {"name_my": ["", "သူငယ်တန်း"]}
    y = admin_client.post(YEARS, {**YEAR, "name_my": "၂၀၂၆–၂၀၂၇ ပညာသင်နှစ်"}, format="json")
    assert y.data["name_my"] == "၂၀၂၆–၂၀၂၇ ပညာသင်နှစ်"
```

```python
# test_terms_api.py
TERMS = "/api/admin/terms/"
YEARS = "/api/admin/academic-years/"

def term_body(year, **kw):
    return {"academic_year": year.id, "name": "Term 1", "name_my": "ပထမ စာသင်ကာလ", "start_date": "2026-06-01", "end_date": "2026-09-30", **kw}

def test_create_terms_listed_by_start_and_audited(admin_client, school):
    year = make_year(school)
    r = admin_client.post(TERMS, term_body(year, name="Term 2", name_my="", start_date="2026-10-01", end_date="2026-12-31"), format="json")
    assert r.status_code == 201 and r.data["name_my"] == ""
    admin_client.post(TERMS, term_body(year), format="json")
    rows = admin_client.get(f"{TERMS}?academic_year={year.id}").data["results"]
    assert [t["name"] for t in rows] == ["Term 1", "Term 2"]
    assert rows[0] == {"id": rows[0]["id"], "academic_year": year.id, "name": "Term 1", "name_my": "ပထမ စာသင်ကာလ", "start_date": "2026-06-01", "end_date": "2026-09-30"}
    assert {l.changes["start_date"][1] for l in AuditLog.objects.filter(action="term.created")} == {"2026-06-01", "2026-10-01"}

def test_a_year_may_have_no_terms(admin_client, school):
    year = make_year(school)
    assert admin_client.get(f"{TERMS}?academic_year={year.id}").data["count"] == 0

@pytest.mark.parametrize("body,expected", [
    ({"end_date": "2026-06-01"}, {"end_date": ["End date must be after the start date."]}),
    ({"start_date": "2026-05-31"}, {"start_date": ["Dates must be inside the academic year."]}),
    ({"end_date": "2027-04-01"}, {"end_date": ["Dates must be inside the academic year."]}),
])
def test_term_date_rules(admin_client, school, body, expected):
    r = admin_client.post(TERMS, term_body(make_year(school), **body), format="json")
    assert r.status_code == 400 and r.data == expected and not Term.objects.exists()

def test_term_name_unique_per_year(admin_client, school):
    year = make_year(school); make_term(year)
    r = admin_client.post(TERMS, term_body(year, start_date="2026-10-01", end_date="2026-12-31"), format="json")
    assert r.data == {"name": ["This year already has a term with this name."]}

def test_terms_of_a_year_cannot_overlap(admin_client, school):
    year = make_year(school); make_term(year)                                  # 1 Jun – 30 Sep 2026
    clash = term_body(year, name="Term 2", start_date="2026-09-30", end_date="2026-12-31")
    assert admin_client.post(TERMS, clash, format="json").data == {"start_date": ["This term overlaps another term in this year."]}
    ok = term_body(year, name="Term 2", start_date="2026-10-01", end_date="2026-12-31")
    assert admin_client.post(TERMS, ok, format="json").status_code == 201

def test_term_edit_does_not_clash_with_itself_and_is_audited(admin_client, school):
    term = make_term(make_year(school))
    r = admin_client.patch(f"{TERMS}{term.id}/", {"end_date": "2026-10-15"}, format="json")
    assert r.status_code == 200
    assert AuditLog.objects.get(action="term.updated").changes == {"end_date": ["2026-09-30", "2026-10-15"]}

def test_term_overlap_race_is_rechecked_under_the_year_lock(admin_client, school, monkeypatch):
    year = make_year(school); make_term(year)
    monkeypatch.setattr(TermSerializer, "validate", lambda self, attrs: attrs)   # both requests passed validation
    with CaptureQueriesContext(connection) as ctx:
        r = admin_client.post(TERMS, term_body(year, name="Term 2"), format="json")
    assert r.status_code == 400 and r.data == {"detail": "This term overlaps another term in this year."}
    assert any("FOR UPDATE" in q["sql"] and "academics_academicyear" in q["sql"] for q in ctx.captured_queries)
    assert Term.objects.count() == 1 and not AuditLog.objects.filter(action="term.created").exists()

def test_term_year_is_fixed_after_create(admin_client, school):
    term = make_term(make_year(school))
    other = make_year(school, "2027–2028", date(2027, 6, 1), date(2028, 3, 31), is_current=False)
    r = admin_client.patch(f"{TERMS}{term.id}/", {"academic_year": other.id}, format="json")
    assert r.status_code == 200
    term.refresh_from_db(); assert term.academic_year_id != other.id

def test_scoped_serializer_without_a_request_has_empty_querysets(school):
    make_year(school)
    assert TermSerializer().fields["academic_year"].queryset.count() == 0          # no context, as in extend_schema
    anon = APIRequestFactory().get("/"); anon.user = AnonymousUser()
    assert TermSerializer(context={"request": anon}).fields["academic_year"].queryset.count() == 0

def test_term_rejects_other_school_year(admin_client, other_school):
    r = admin_client.post(TERMS, term_body(make_year(other_school)), format="json")
    assert r.status_code == 400 and "academic_year" in r.data and not Term.objects.exists()

def test_delete_term_is_audited_and_a_year_with_terms_is_blocked(admin_client, school):
    year = make_year(school, is_current=False); term = make_term(year)
    r = admin_client.delete(f"{YEARS}{year.id}/")
    assert r.data == {"detail": "Can't delete this academic year. It is still used by: terms (1).", "used_by": {"term": 1}}
    assert admin_client.delete(f"{TERMS}{term.id}/").status_code == 204
    assert AuditLog.objects.get(action="term.deleted").changes["name"] == ["Term 1", None]

def test_year_dates_cannot_shrink_past_its_terms(admin_client, school):
    year = make_year(school); make_term(year)                                  # 1 Jun – 30 Sep 2026
    r = admin_client.patch(f"{YEARS}{year.id}/", {"start_date": "2026-07-01"}, format="json")
    assert r.data == {"detail": "Some terms or enrolments fall outside these dates. Change them first."}
    year.refresh_from_db(); assert year.start_date == date(2026, 6, 1)
    assert admin_client.patch(f"{YEARS}{year.id}/", {"end_date": "2027-02-28"}, format="json").status_code == 200

@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_term_is_404(admin_client, other_school, method):
    victim = make_term(make_year(other_school))
    assert getattr(admin_client, method)(f"{TERMS}{victim.id}/", {"name": "Hacked"}, format="json").status_code == 404
    victim.refresh_from_db(); assert victim.name == "Term 1"

def test_signed_out_401_and_non_admin_403(api_client, make_user):
    assert api_client.get(TERMS).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(TERMS).status_code == 403
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_years_grades_api.py tests/test_terms_api.py -v`. Expected: collection errors (`ModuleNotFoundError` for `apps.academics.serializers`, which the tests import).
- [ ] **Step 3: Implement** `api_base.py`, the audit values, the services, the serializers, the viewsets and the router registration. Views pass `ip=get_client_ip(request)` to `record_audit` and to services.
  - **If this runs long:** do it in two passes. First `api_base.py` + years + grades, then run `tests/test_years_grades_api.py` and the schema test, and commit (`"backend: audited school viewset base, academic years and grades API"`). Then terms, `test_terms_api.py`, and a second commit.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass, including `tests/test_models.py`'s schema test (`spectacular --fail-on-warn`) and `GET /api/schema/`.
- [ ] **Step 5: Commit.** `git commit -m "backend: audited school viewset base, academic years, terms and grades API"`

---

### Task 3: Sections, subjects, curriculum and teacher options API

**Files:**
- Create: `backend/apps/academics/selectors.py` (with `eligible_teachers` only; Task 4 adds the rest)
- Modify: `backend/apps/academics/{serializers,services,api}.py`, `backend/config/urls.py` (explicit `path`s for `api/admin/curriculum/` and `api/admin/teacher-options/`, placed before the router include)
- Test: `backend/tests/test_sections_subjects_curriculum_api.py`

**Interfaces:**
- Consumes: the Task 2 `api_base` pieces and `AuditAction` values.
- Produces:
  - `eligible_teachers(school) -> QuerySet[User]`: `role=FACULTY, is_active=True, school=school`, ordered by `full_name`.
  - `teacher_choices(school, current: User | None = None) -> QuerySet[User]`: `eligible_teachers(school)`, plus `current` when it's given and belongs to `school` (`eligible | User.objects.filter(pk=current.pk, school=school)`). On PATCH, serializers scope the teacher field with the instance's current teacher, so re-sending the unchanged (possibly now inactive) teacher passes, and only a changed teacher is checked as active faculty. Task 4 reuses it.
  - `PersonOptionSerializer`: `id, full_name, email`. Task 5 reuses it.
  - Section, subject and curriculum serializers:
    - `SectionSerializer`
      - scoped querysets: `academic_year` and `grade` to the school; `class_teacher` to `teacher_choices(school, self.instance.class_teacher if self.instance else None)`
      - `academic_year` and `grade` are read-only on update (in `__init__`, when `self.instance` is set), like `TermSerializer`
      - `display_name`, `display_name_my`, `grade_name`, `grade_name_my`, `class_teacher_name` are `CharField(read_only=True)`; `class_teacher_is_active` is `BooleanField(read_only=True, allow_null=True)` (`None` with no class teacher)
      - audit fields: `academic_year, grade, name, name_my, room, class_teacher`
    - `SubjectSerializer` (audit fields `name, name_my, code`)
    - `CurriculumEntrySerializer` (list rows; `subject_name_my` = `subject.name_my or subject.name`)
    - `CurriculumSetSerializer` (PUT body; `subjects` is a `PrimaryKeyRelatedField(many=True)` scoped to the school)
  - `SectionViewSet` (prefix `sections`) and `SubjectViewSet` (prefix `subjects`). Both use `ReferencePagination` and filter with `int_param`.
    - `SectionViewSet.integrity_messages`: `section_unique_in_year` → "This grade already has a section with this name in this year."
    - `SubjectViewSet.integrity_messages`: `subject_name_unique` → "A subject with this name already exists.", `subject_code_unique` → "A subject with this code already exists."
  - `set_curriculum(*, actor, year, grade, subjects: list[Subject], ip=None) -> list[int]`
    - runs in `transaction.atomic()`
    - if a removed subject has a `TeachingAssignment` for this year in this grade's sections, raise `RuleError("Remove the teacher assignments for the removed subjects first.")`
    - adds and deletes entries, and returns the sorted subject ids
    - audits `curriculum.updated` with target = the grade and `changes={"academic_year": [year.name, year.name], "subjects": [before_names, after_names]}` (names sorted). No entry if the set didn't change.
  - `CurriculumView(SchoolScopedMixin, RuleErrorMixin, generics.ListAPIView)`: `pagination_class = ReferencePagination` (200, so the grid never saves from a partial page); GET lists entries (filters `academic_year`, `grade`); PUT calls `set_curriculum`. Annotate PUT with `extend_schema(request=CurriculumSetSerializer, responses=CurriculumSetSerializer)`.
  - `TeacherOptionsView(SchoolScopedMixin, generics.ListAPIView)`: queryset is `User` faculty and active; `pagination_class = None`; uses `PersonOptionSerializer`.

- [ ] **Step 1: Write the failing tests.**

```python
def test_create_section_with_class_teacher_is_audited(admin_client, school, make_user):
    year, grade = make_year(school), make_grade(school)
    teacher = make_user("t1@demo.test", full_name="Daw Hnin Wai")
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A", "class_teacher": teacher.id}, format="json")
    assert r.status_code == 201 and (r.data["display_name"], r.data["class_teacher_name"]) == ("Grade 5 A", "Daw Hnin Wai")
    assert AuditLog.objects.get(action="section.created").changes["class_teacher"] == [None, teacher.id]

@pytest.mark.parametrize("kind", ["other_school", "student_role", "inactive"])
def test_class_teacher_must_be_active_faculty_of_this_school(admin_client, school, other_school, make_user, kind):
    teacher = {"other_school": lambda: make_user("x@other.test", school=other_school),
               "student_role": lambda: make_user("s@demo.test", role=Role.STUDENT),
               "inactive": lambda: make_user("off@demo.test", is_active=False)}[kind]()
    r = admin_client.post("/api/admin/sections/", {"academic_year": make_year(school).id, "grade": make_grade(school).id, "name": "A", "class_teacher": teacher.id}, format="json")
    assert r.status_code == 400 and "class_teacher" in r.data and not Section.objects.exists()

def test_section_rejects_other_school_year(admin_client, school, other_school):
    r = admin_client.post("/api/admin/sections/", {"academic_year": make_year(other_school).id, "grade": make_grade(school).id, "name": "A"}, format="json")
    assert r.status_code == 400 and "academic_year" in r.data

def test_section_duplicate_name(admin_client, school):
    year, grade = make_year(school), make_grade(school); make_section(year, grade, "A")
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A"}, format="json")
    assert r.data == {"name": ["This grade already has a section with this name in this year."]}

def test_sections_filter_and_order(admin_client, school):
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g1, g5 = make_grade(school, "Grade 1", 1), make_grade(school)
    make_section(year, g5, "B"); make_section(year, g5, "A"); make_section(year, g1, "A"); make_section(prev, g1, "A")
    names = lambda q: [s["display_name"] for s in admin_client.get(f"/api/admin/sections/?{q}").data["results"]]
    assert names(f"academic_year={year.id}") == ["Grade 1 A", "Grade 5 A", "Grade 5 B"]
    assert names(f"academic_year={year.id}&grade={g5.id}") == ["Grade 5 A", "Grade 5 B"]
    assert admin_client.get("/api/admin/sections/?grade=abc").data == {"grade": ["Enter a whole number."]}

def test_subject_name_and_code_rules(admin_client):
    post = lambda body: admin_client.post("/api/admin/subjects/", body, format="json")
    assert post({"name": "Mathematics", "code": "MAT"}).status_code == 201
    assert post({"name": "Art", "code": ""}).status_code == 201 and post({"name": "Music", "code": ""}).status_code == 201
    assert post({"name": "Maths", "code": "MAT"}).data == {"code": ["A subject with this code already exists."]}
    assert post({"name": "Mathematics", "code": ""}).data == {"name": ["A subject with this name already exists."]}

def test_put_curriculum_replaces_subjects_and_audits(admin_client, school):
    year, grade = make_year(school), make_grade(school)
    mya, eng, mat = make_subject(school, "Myanmar", "MYA"), make_subject(school, "English", "ENG"), make_subject(school)
    add_curriculum(year, grade, mya)
    body = {"academic_year": year.id, "grade": grade.id, "subjects": [mat.id, eng.id]}
    r = admin_client.put("/api/admin/curriculum/", body, format="json")
    assert r.status_code == 200 and r.data == {"academic_year": year.id, "grade": grade.id, "subjects": sorted([eng.id, mat.id])}
    rows = admin_client.get(f"/api/admin/curriculum/?academic_year={year.id}&grade={grade.id}").data["results"]
    assert [e["subject_name"] for e in rows] == ["English", "Mathematics"]
    assert AuditLog.objects.get(action="curriculum.updated").changes == {"academic_year": ["2026–2027", "2026–2027"], "subjects": [["Myanmar"], ["English", "Mathematics"]]}
    admin_client.put("/api/admin/curriculum/", body, format="json")
    assert AuditLog.objects.filter(action="curriculum.updated").count() == 1    # unchanged: no entry

def test_curriculum_rejects_other_school_subject(admin_client, school, other_school):
    r = admin_client.put("/api/admin/curriculum/", {"academic_year": make_year(school).id, "grade": make_grade(school).id, "subjects": [make_subject(other_school).id]}, format="json")
    assert r.status_code == 400 and "subjects" in r.data and not CurriculumEntry.objects.exists()

def test_curriculum_subject_with_teacher_cannot_be_removed(admin_client, school, make_user):
    year, grade, mat = make_year(school), make_grade(school), make_subject(school)
    add_curriculum(year, grade, mat)
    TeachingAssignment.objects.create(school=school, academic_year=year, section=make_section(year, grade), subject=mat, teacher=make_user("t1@demo.test"))
    r = admin_client.put("/api/admin/curriculum/", {"academic_year": year.id, "grade": grade.id, "subjects": []}, format="json")
    assert r.data == {"detail": "Remove the teacher assignments for the removed subjects first."} and CurriculumEntry.objects.count() == 1

def test_teacher_options_lists_active_faculty_of_this_school(admin_client, make_user, other_school):
    make_user("b@demo.test", full_name="U Min Thu"); make_user("a@demo.test", full_name="Daw Ei Phyu")
    make_user("off@demo.test", is_active=False); make_user("s@demo.test", role=Role.STUDENT)
    make_user("x@other.test", school=other_school)
    assert [o["full_name"] for o in admin_client.get("/api/admin/teacher-options/").data] == ["Daw Ei Phyu", "U Min Thu"]

@pytest.mark.parametrize("prefix,factory", [("sections", lambda s: make_section(make_year(s), make_grade(s))), ("subjects", make_subject)])
@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_rows_are_404(admin_client, other_school, prefix, factory, method):
    victim = factory(other_school)
    assert getattr(admin_client, method)(f"/api/admin/{prefix}/{victim.id}/", {"name": "Hacked"}, format="json").status_code == 404
    assert type(victim).objects.filter(pk=victim.pk, name=victim.name).exists()

@pytest.mark.parametrize("url", ["/api/admin/sections/", "/api/admin/subjects/", "/api/admin/curriculum/", "/api/admin/teacher-options/"])
def test_signed_out_401_and_non_admin_403(api_client, make_user, url):
    assert api_client.get(url).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(url).status_code == 403

def test_section_room_name_my_and_burmese_label(admin_client, school):
    year, grade = make_year(school), make_grade(school, name_my="ပဉ္စမတန်း")
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A", "room": "Room 12"}, format="json")
    assert (r.data["room"], r.data["name_my"], r.data["display_name"], r.data["display_name_my"]) == ("Room 12", "", "Grade 5 A", "ပဉ္စမတန်း A")
    assert AuditLog.objects.get(action="section.created").changes["room"] == [None, "Room 12"]
    too_long = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "B", "room": "x" * 31}, format="json")
    assert too_long.status_code == 400 and "room" in too_long.data

def test_subject_name_my_and_curriculum_labels(admin_client, school):
    r = admin_client.post("/api/admin/subjects/", {"name": "Science", "name_my": "သိပ္ပံ", "code": "SCI"}, format="json")
    assert r.data["name_my"] == "သိပ္ပံ"
    year, grade = make_year(school), make_grade(school)
    add_curriculum(year, grade, make_subject(school, name_my="သင်္ချာ"), make_subject(school, "Art", ""))
    rows = admin_client.get(f"/api/admin/curriculum/?academic_year={year.id}").data["results"]
    assert [(e["subject_name"], e["subject_name_my"]) for e in rows] == [("Art", "Art"), ("Mathematics", "သင်္ချာ")]

def test_section_grade_name_my_and_teacher_active_flag(admin_client, school, make_user):
    year, grade = make_year(school), make_grade(school, name_my="ပဉ္စမတန်း")
    t = make_user("t1@demo.test")
    with_t, without = make_section(year, grade, "A", class_teacher=t), make_section(year, grade, "B")
    get = lambda s: admin_client.get(f"/api/admin/sections/{s.id}/").data
    assert (get(with_t)["grade_name_my"], get(with_t)["class_teacher_is_active"], get(without)["class_teacher_is_active"]) == ("ပဉ္စမတန်း", True, None)
    User.objects.filter(pk=t.pk).update(is_active=False)
    assert get(with_t)["class_teacher_is_active"] is False

def test_unchanged_inactive_class_teacher_can_be_resent_on_patch(admin_client, school, make_user):
    t, off = make_user("t1@demo.test"), make_user("off@demo.test", is_active=False)
    section = make_section(make_year(school), make_grade(school), class_teacher=t)
    User.objects.filter(pk=t.pk).update(is_active=False)
    r = admin_client.patch(f"/api/admin/sections/{section.id}/", {"room": "Room 7", "class_teacher": t.id}, format="json")
    assert r.status_code == 200 and r.data["room"] == "Room 7"                  # same teacher re-sent: accepted
    r = admin_client.patch(f"/api/admin/sections/{section.id}/", {"class_teacher": off.id}, format="json")
    assert r.status_code == 400 and "class_teacher" in r.data                   # a changed teacher must be active

def test_section_year_and_grade_are_fixed_after_create(admin_client, school):
    year, grade = make_year(school), make_grade(school); section = make_section(year, grade)
    other_year = make_year(school, "2027–2028", date(2027, 6, 1), date(2028, 3, 31), is_current=False)
    r = admin_client.patch(f"/api/admin/sections/{section.id}/", {"academic_year": other_year.id, "grade": make_grade(school, "Grade 6", 6).id}, format="json")
    assert r.status_code == 200
    section.refresh_from_db(); assert (section.academic_year_id, section.grade_id) == (year.id, grade.id)

def test_curriculum_list_is_one_reference_page(admin_client, school):
    year, grade = make_year(school), make_grade(school)
    add_curriculum(year, grade, *[make_subject(school, f"Subject {i:02}", f"S{i:02}") for i in range(25)])
    body = admin_client.get(f"/api/admin/curriculum/?academic_year={year.id}").data
    assert (body["count"], len(body["results"]), body["next"]) == (25, 25, None)

def test_duplicate_section_race_returns_400_detail(admin_client, school, monkeypatch):
    year, grade = make_year(school), make_grade(school); make_section(year, grade, "A")
    monkeypatch.setattr(SectionSerializer, "validate", lambda self, attrs: attrs)
    r = admin_client.post("/api/admin/sections/", {"academic_year": year.id, "grade": grade.id, "name": "A"}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "This grade already has a section with this name in this year."}
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_sections_subjects_curriculum_api.py -v`. Expected: an `ImportError` at collection (`SectionSerializer` doesn't exist yet).
- [ ] **Step 3: Implement** as specified in Interfaces.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass (the schema test included).
- [ ] **Step 5: Commit.** `git commit -m "backend: sections, subjects, curriculum and teacher options API"`

---

### Task 4: Teaching assignments API and academic selectors

**Files:**
- Modify: `backend/apps/academics/{serializers,api,selectors}.py`, `backend/config/urls.py`, `backend/tests/academic_factories.py` (add `assign`)
- Test: `backend/tests/test_teaching_assignments_api.py`, `backend/tests/test_academic_selectors.py`

**Interfaces:**
- Consumes: Tasks 2–3 (`AuditedSchoolViewSet`, `SchoolScopedSerializer`, `ReferencePagination`, `eligible_teachers`, `teacher_choices`).
- Produces:
  - `TeachingAssignmentSerializer`
    - scoped querysets: `section` and `subject` to the school; `teacher` to `teacher_choices(school, self.instance.teacher if self.instance else None)` (an unchanged inactive teacher may be re-sent on PATCH)
    - `teacher_is_active`: `BooleanField(source="teacher.is_active", read_only=True)`
    - `validate()` sets `attrs["academic_year"] = section.academic_year`, then checks, in this order:
      - the subject is in `CurriculumEntry(academic_year, grade=section.grade)`
      - no other assignment exists for `(section, subject)`, excluding the instance
    - read-only labels: `section_name` / `section_name_my` (the section's `display_name` / `display_name_my`), `subject_name` / `subject_name_my` (`subject.name_my or subject.name`)
    - audit fields: `academic_year, section, subject, teacher`
  - `TeachingAssignmentViewSet` (prefix `teaching-assignments`; `pagination_class = ReferencePagination`; filters `academic_year`, `section`, `teacher`; ordered `order_by("section", "subject__name")`; `integrity_messages` has `one_teacher_per_section_subject`).
  - Selectors in `apps/academics/selectors.py` (every one filters by school). Import `from django.utils import timezone` and call `timezone.localdate()`, so tests can monkeypatch today.
    - `current_academic_year(school) -> AcademicYear | None`
    - `current_term(school, on_date: date | None = None) -> Term | None`
      - looks only in `current_academic_year(school)`; None when there's no current year
      - returns the term with `start_date <= d <= end_date`, where `d = on_date or timezone.localdate()`; None between terms or outside the year
    - `terms_for_year(school, year: AcademicYear | None = None) -> QuerySet[Term]`: `school=school, academic_year=year or current`, ordered by `start_date`; `.none()` when there's no year
    - `teacher_assignments(user, year: AcademicYear | None = None) -> QuerySet[TeachingAssignment]`
      - `school=user.school, teacher=user, academic_year=year or current`
      - `.none()` when there's no year
      - `select_related("section__grade", "subject")`, ordered by section, then subject name
    - `sections_for_teacher(user, year=None) -> QuerySet[Section]`: sections in that year where the user teaches a subject **or** is class teacher; `distinct()`, model ordering. This is **the teacher rule** that Task 6's `teacher_can_see_student` and `students_for_teacher` reuse.
    - `assignment_for(user, section, subject) -> TeachingAssignment | None`: `TeachingAssignment(school=user.school, teacher=user, section=section, subject=subject)` or None. The section fixes the year (no current-year check). Being class teacher alone gives no subject rights.
  - Factory `assign(section, subject, teacher) -> TeachingAssignment` (doesn't check the curriculum).

- [ ] **Step 1: Write the failing tests.**

```python
def allocation(school):
    year, grade = make_year(school), make_grade(school)
    section, mat = make_section(year, grade), make_subject(school)
    add_curriculum(year, grade, mat)
    return year, section, mat

def test_assign_teacher_takes_year_from_section_and_audits(admin_client, school, make_user):
    year, section, mat = allocation(school); t = make_user("t1@demo.test", full_name="U Min Thu")
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": mat.id, "teacher": t.id}, format="json")
    assert r.status_code == 201 and r.data["academic_year"] == year.id
    assert (r.data["teacher_name"], r.data["subject_name"], r.data["section_name"]) == ("U Min Thu", "Mathematics", "Grade 5 A")
    assert AuditLog.objects.get(action="teaching_assignment.created").changes["teacher"] == [None, t.id]

def test_subject_must_be_in_curriculum(admin_client, school, make_user):
    _, section, _ = allocation(school)
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": make_subject(school, "Art", "").id, "teacher": make_user("t1@demo.test").id}, format="json")
    assert r.data == {"subject": ["This subject isn't in this grade's curriculum for this year."]}

def test_one_teacher_per_subject_per_section(admin_client, school, make_user):
    _, section, mat = allocation(school); assign(section, mat, make_user("t1@demo.test"))
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": mat.id, "teacher": make_user("t2@demo.test").id}, format="json")
    assert r.data == {"subject": ["This subject already has a teacher in this section."]}

@pytest.mark.parametrize("kind", ["other_school", "student_role", "inactive"])
def test_teacher_must_be_active_faculty_of_this_school(admin_client, school, other_school, make_user, kind):
    _, section, mat = allocation(school)
    teacher = {"other_school": lambda: make_user("x@other.test", school=other_school),
               "student_role": lambda: make_user("s@demo.test", role=Role.STUDENT),
               "inactive": lambda: make_user("off@demo.test", is_active=False)}[kind]()
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": section.id, "subject": mat.id, "teacher": teacher.id}, format="json")
    assert r.status_code == 400 and "teacher" in r.data and not TeachingAssignment.objects.exists()

def test_other_school_section_is_rejected(admin_client, school, other_school, make_user):
    _, foreign_section, _ = allocation(other_school); _, _, mat = allocation(school)
    r = admin_client.post("/api/admin/teaching-assignments/", {"section": foreign_section.id, "subject": mat.id, "teacher": make_user("t1@demo.test").id}, format="json")
    assert r.status_code == 400 and "section" in r.data

def test_change_teacher_audits_diff_and_filters(admin_client, school, make_user):
    _, section, mat = allocation(school); t1, t2 = make_user("t1@demo.test"), make_user("t2@demo.test")
    a = assign(section, mat, t1)
    admin_client.patch(f"/api/admin/teaching-assignments/{a.id}/", {"teacher": t2.id}, format="json")
    assert AuditLog.objects.get(action="teaching_assignment.updated").changes == {"teacher": [t1.id, t2.id]}
    assert admin_client.get(f"/api/admin/teaching-assignments/?teacher={t1.id}").data["count"] == 0
    assert admin_client.get(f"/api/admin/teaching-assignments/?section={section.id}").data["count"] == 1

@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_assignment_is_404(admin_client, other_school, make_user, method):
    _, section, mat = allocation(other_school)
    victim = assign(section, mat, make_user("x@other.test", school=other_school))
    assert getattr(admin_client, method)(f"/api/admin/teaching-assignments/{victim.id}/", {}, format="json").status_code == 404

def test_assignment_rows_carry_burmese_labels(admin_client, school, make_user):
    _, section, mat = allocation(school)
    Subject.objects.filter(pk=mat.pk).update(name_my="သင်္ချာ")
    a = assign(section, mat, make_user("t1@demo.test"))
    row = admin_client.get(f"/api/admin/teaching-assignments/{a.id}/").data
    assert (row["section_name_my"], row["subject_name_my"], row["teacher_is_active"]) == ("Grade 5 A", "သင်္ချာ", True)

def test_inactive_teacher_flag_and_unchanged_resend(admin_client, school, make_user):
    _, section, mat = allocation(school); t = make_user("t1@demo.test")
    a = assign(section, mat, t)
    User.objects.filter(pk=t.pk).update(is_active=False)
    assert admin_client.get(f"/api/admin/teaching-assignments/{a.id}/").data["teacher_is_active"] is False
    assert admin_client.patch(f"/api/admin/teaching-assignments/{a.id}/", {"teacher": t.id}, format="json").status_code == 200
    off = make_user("off@demo.test", is_active=False)
    r = admin_client.patch(f"/api/admin/teaching-assignments/{a.id}/", {"teacher": off.id}, format="json")
    assert r.status_code == 400 and "teacher" in r.data

def test_teaching_assignments_list_is_one_reference_page(admin_client, school, make_user):
    year, grade, t = make_year(school), make_grade(school), make_user("t1@demo.test")
    subjects = [make_subject(school, f"Subject {i:02}", f"S{i:02}") for i in range(25)]
    add_curriculum(year, grade, *subjects); section = make_section(year, grade)
    for s in subjects: assign(section, s, t)
    body = admin_client.get(f"/api/admin/teaching-assignments/?section={section.id}").data
    assert (body["count"], len(body["results"]), body["next"]) == (25, 25, None)
```

```python
# test_academic_selectors.py
def test_current_academic_year_is_per_school(school, other_school):
    assert current_academic_year(school) is None
    year = make_year(school); make_year(other_school)
    assert current_academic_year(school) == year

def test_teacher_assignments_default_to_current_year(school, make_user):
    t = make_user("t1@demo.test"); grade, mat = make_grade(school), make_subject(school)
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    for y in (cur, prev):
        assign(make_section(y, grade), mat, t)
    assert [a.academic_year for a in teacher_assignments(t)] == [cur]
    assert [a.academic_year for a in teacher_assignments(t, year=prev)] == [prev]

def test_teacher_assignments_empty_without_current_year(school, make_user):
    assert list(teacher_assignments(make_user("t1@demo.test"))) == []

def test_sections_for_teacher_includes_class_sections_once(school, make_user):
    t = make_user("t1@demo.test"); year, grade = make_year(school), make_grade(school)
    a, b = make_section(year, grade, "A"), make_section(year, grade, "B", class_teacher=t)
    assign(a, make_subject(school), t); assign(a, make_subject(school, "Science", "SCI"), t)
    assert [s.display_name for s in sections_for_teacher(t)] == ["Grade 5 A", "Grade 5 B"]

def test_current_term_uses_the_current_year_and_the_date(school, other_school):
    assert current_term(school, on_date=date(2026, 7, 1)) is None                # no current year
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    t1 = make_term(year); t2 = make_term(year, "Term 2", date(2026, 10, 15), date(2026, 12, 31))
    make_term(prev, "Old", date(2025, 6, 1), date(2025, 9, 30))
    make_term(make_year(other_school), "Elsewhere", date(2026, 6, 1), date(2026, 9, 30))
    assert current_term(school, on_date=date(2026, 6, 1)) == t1
    assert current_term(school, on_date=date(2026, 9, 30)) == t1                 # the end date is inside the term
    assert current_term(school, on_date=date(2026, 10, 5)) is None               # between terms
    assert current_term(school, on_date=date(2025, 7, 1)) is None                # only the current year counts
    assert current_term(school, on_date=date(2026, 12, 31)) == t2

def test_current_term_defaults_to_today(school, monkeypatch):
    t1 = make_term(make_year(school))
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 7, 1))
    assert current_term(school) == t1

def test_terms_for_year_default_to_current_year(school, other_school):
    assert list(terms_for_year(school)) == []
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    t2 = make_term(year, "Term 2", date(2026, 10, 1), date(2026, 12, 31)); t1 = make_term(year)
    old = make_term(prev, "Old", date(2025, 6, 1), date(2025, 9, 30))
    assert list(terms_for_year(school)) == [t1, t2] and list(terms_for_year(school, year=prev)) == [old]
    assert list(terms_for_year(other_school, year=year)) == []                     # another school's year gives nothing

def test_assignment_for_checks_teacher_section_and_subject(school, other_school, make_user):
    t, other = make_user("t1@demo.test"), make_user("t2@demo.test")
    year, grade = make_year(school), make_grade(school)
    a_sec, b_sec = make_section(year, grade, "A"), make_section(year, grade, "B", class_teacher=t)
    mat, sci = make_subject(school), make_subject(school, "Science", "SCI")
    a = assign(a_sec, mat, t); assign(a_sec, sci, other)
    assert assignment_for(t, a_sec, mat) == a
    assert assignment_for(t, a_sec, sci) is None              # someone else teaches it
    assert assignment_for(t, b_sec, mat) is None              # class teacher, but not assigned the subject
    assert assignment_for(make_user("x@other.test", school=other_school), a_sec, mat) is None
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_teaching_assignments_api.py tests/test_academic_selectors.py -v`. Expected: 404s and ImportError.
- [ ] **Step 3: Implement** as specified in Interfaces.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: teaching assignments API and academic selectors"`

---

### Task 5: Student records and enrolment API

**Files:**
- Create: `backend/apps/students/{__init__,apps,models,admin,serializers,services,api}.py`, `migrations/0001_initial.py` (generated)
- Modify: `backend/config/settings.py` (add `"apps.students"`), `backend/config/urls.py`, `backend/apps/academics/services.py` (`dates_exclude_records` also checks enrolments), `backend/tests/academic_factories.py` (add `make_student`, `enrol`)
- Test: `backend/tests/test_students_api.py`, `backend/tests/test_enrollments_api.py`

**Interfaces:**
- Consumes: Tasks 1–4 (`api_base`, `PersonOptionSerializer`, `current_academic_year`, `Section`, `dates_exclude_records`).
- Produces, models:
  - `Gender(TextChoices)`: `MALE="male"`, `FEMALE="female"`, `OTHER="other"`.
  - `Student(school, admission_no: Char(30), full_name: Char(150), name_my: Char(150, blank), date_of_birth: Date, gender, admission_date: Date null blank, is_active=True, user: OneToOne(User, null, SET_NULL, related_name="student_record"), created_at)`
    - ordering `["full_name", "admission_no"]`
    - constraint `student_admission_no_unique` on `(school, admission_no)`
  - `Enrollment(school, academic_year→"enrollments", section→"enrollments", student→"enrollments", roll_no: PositiveSmallInteger null, start_date: Date, end_date: Date null blank)`
    - all PROTECT; `verbose_name = "enrolment"`, `verbose_name_plural = "enrolments"`
    - constraints:
      - `one_enrollment_per_student_per_year` on `(student, academic_year)`
      - `roll_no_unique_in_section` on `(section, roll_no)` with `condition=Q(roll_no__isnull=False)`
      - `enrollment_end_not_before_start`: `CheckConstraint(condition=Q(end_date__isnull=True) | Q(end_date__gte=F("start_date")))`
    - "inside the year" is checked in the serializer; it can't be a database constraint.
- Produces, services: `dates_exclude_records` (Task 2) also returns True when any of the year's enrolments has `start_date < start`, `start_date > end` or `end_date > end`. Use the reverse relation `year.enrollments`, so `academics` doesn't import `students`.
- Produces, serializers:
  - `StudentSerializer`: contract fields.
    - `user` is a nested `PersonOptionSerializer`, read-only.
    - `enrollment` is a `SerializerMethodField` (annotated with `extend_schema_field`). It reads `getattr(obj, "year_enrollments", None)` (set by `get_queryset`); when that's missing (create and action responses never go through `get_queryset`), it queries `obj.enrollments.filter(academic_year=current_academic_year(obj.school)).select_related("section__grade").first()`. Its `section_name_my` is the section's `display_name_my`.
    - `validate()` checks admission-number uniqueness and that `date_of_birth <= today`. `admission_date` has no extra rule.
    - audit fields: `admission_no, full_name, name_my, date_of_birth, gender, admission_date, is_active`
  - `EnrollmentSerializer`: contract fields.
    - scoped querysets: `section` and `student` to the school
    - `roll_no` has `min_value=1` (`extra_kwargs`), so 0 → 400 on `roll_no`
    - `section_name_my` = the section's `display_name_my`
    - `validate()` sets `attrs["academic_year"] = section.academic_year`, then checks:
      - the student is active (**create only**: a deactivated student's enrolment can still be edited or marked as left)
      - on PATCH, the section is in the same year
      - one enrolment per student per year
      - the roll number is unique in the section
      - then the contract's enrolment date checks, in order. On create without `start_date`, first set `attrs["start_date"]` to `timezone.localdate()` if it's inside the year, else `year.start_date`. On PATCH, use the stored value for any date not sent.
    - `student` is read-only on update
    - audit fields: `academic_year, section, student, roll_no, start_date, end_date`
  - `LinkAccountSerializer`: `user = PrimaryKeyRelatedField`, scoped to `User(school=school, role=STUDENT, is_active=True)` (the same people `account-options` lists, apart from the "unlinked" filter, which the service checks).
- Produces, services (each in `transaction.atomic()`, audited):
  - `link_account(*, actor, student, user, ip=None) -> Student`
    - `User.objects.select_for_update().get(pk=user.pk)` first
    - student already linked → `RuleError("Unlink the current account first.")`
    - user linked elsewhere, or an `IntegrityError` → `RuleError("This account is already linked to another student.")`
    - audit `student.account_linked`, `changes={"user": [None, user.email]}`
  - `unlink_account(*, actor, student, ip=None) -> Student`
    - no account → `RuleError("This student has no linked account.")`
    - audit `student.account_unlinked`, `changes={"user": [email, None]}`
- Produces, views:
  - `StudentViewSet` (prefix `students`, default pagination)
    - class attribute `queryset = Student.objects.all()`, and `get_queryset` returns `Student.objects.none()` first when `getattr(self, "swagger_fake_view", False)` (drf-spectacular's schema run, where the user is anonymous and has no school)
    - `get_queryset` resolves the year: `int_param("academic_year")` looked up within the school (a sent id that isn't this school's → `Student.objects.none()`), else `current_academic_year`. It prefetches `Prefetch("enrollments", Enrollment.objects.filter(academic_year=year).select_related("section__grade"), to_attr="year_enrollments")`.
    - applies the contract filters; `status` other than `active`/`inactive` raises `ValidationError({"status": ["Choose one of: active, inactive."]})`
    - actions: `link-account` (POST), `unlink-account` (POST) and `account-options` (GET, `detail=False`, unpaginated `PersonOptionSerializer` of active, unlinked student users, ordered by `full_name`, `email`)
      - `link-account` and `unlink-account` call `self.get_object()` **before** validating the body (another school's id → 404 even with a bad body), then serialize the student the service returns
      - annotations: `link-account` `extend_schema(request=LinkAccountSerializer, responses=StudentSerializer)`; `unlink-account` `extend_schema(request=None, responses=StudentSerializer)`; `account-options` `extend_schema(responses=PersonOptionSerializer(many=True))`
    - `integrity_messages`: `student_admission_no_unique`
  - `EnrollmentViewSet` (prefix `enrollments`, default pagination; filters `academic_year`, `section`; ordered `order_by("section", F("roll_no").asc(nulls_last=True), "student__full_name")`; `integrity_messages` for all three of its constraints, `enrollment_end_not_before_start` → `leftBeforeStart`).

- [ ] **Step 1: Write the failing tests.**

```python
STUDENTS = "/api/admin/students/"
STUDENT = {"admission_no": "DPS-0001", "full_name": "Aung Myat", "name_my": "အောင်မြတ်", "date_of_birth": "2016-04-12", "gender": "male"}

def test_create_student_is_audited(admin_client):
    r = admin_client.post(STUDENTS, STUDENT, format="json")
    assert r.status_code == 201 and (r.data["is_active"], r.data["user"], r.data["enrollment"]) == (True, None, None)
    assert AuditLog.objects.get(action="student.created").changes["date_of_birth"] == [None, "2016-04-12"]

def test_student_validation(admin_client, other_school):
    make_student(other_school, "DPS-0001")                                    # same number elsewhere is fine
    assert admin_client.post(STUDENTS, STUDENT, format="json").status_code == 201
    assert admin_client.post(STUDENTS, STUDENT, format="json").data == {"admission_no": ["A student with this admission number already exists."]}
    future = {**STUDENT, "admission_no": "DPS-0002", "date_of_birth": "2999-01-01"}
    assert admin_client.post(STUDENTS, future, format="json").data == {"date_of_birth": ["Date of birth can't be in the future."]}
    assert "gender" in admin_client.post(STUDENTS, {**STUDENT, "admission_no": "DPS-0003", "gender": "x"}, format="json").data

def test_list_search_filters_and_embedded_enrollment(admin_client, school):
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g1, g5 = make_grade(school, "Grade 1", 1), make_grade(school)
    a, b = make_section(year, g5, "A"), make_section(year, g1, "A")
    enrol(make_student(school, "DPS-0001", "Aung Myat"), a, roll_no=1)
    enrol(make_student(school, "DPS-0002", "Su Myat Noe"), b)
    make_student(school, "DPS-0003", "Ye Yint", is_active=False)
    names = lambda q: [s["full_name"] for s in admin_client.get(f"{STUDENTS}?{q}").data["results"]]
    assert names("") == ["Aung Myat", "Su Myat Noe", "Ye Yint"]
    assert names("search=myat") == ["Aung Myat", "Su Myat Noe"] and names("search=DPS-0003") == ["Ye Yint"]
    assert names(f"grade={g5.id}") == ["Aung Myat"] and names(f"section={b.id}") == ["Su Myat Noe"]
    assert names("status=inactive") == ["Ye Yint"] and names(f"academic_year={prev.id}&grade={g5.id}") == []
    row = admin_client.get(f"{STUDENTS}?search=DPS-0001").data["results"][0]
    assert row["enrollment"] == {"id": Enrollment.objects.get(section=a).id, "academic_year": year.id, "section": a.id, "section_name": "Grade 5 A",
                                 "section_name_my": "Grade 5 A", "grade": g5.id, "roll_no": 1, "start_date": "2026-06-01", "end_date": None}

def test_link_and_unlink_account(admin_client, school, make_user):
    s = make_student(school); u = make_user("student1@demo.test", role=Role.STUDENT, full_name="Aung Myat")
    r = admin_client.post(f"{STUDENTS}{s.id}/link-account/", {"user": u.id}, format="json")
    assert r.data["user"] == {"id": u.id, "email": "student1@demo.test", "full_name": "Aung Myat"}
    assert AuditLog.objects.get(action="student.account_linked").changes == {"user": [None, "student1@demo.test"]}
    assert admin_client.post(f"{STUDENTS}{s.id}/unlink-account/").data["user"] is None
    assert AuditLog.objects.get(action="student.account_unlinked").changes == {"user": ["student1@demo.test", None]}
    assert admin_client.post(f"{STUDENTS}{s.id}/unlink-account/").data == {"detail": "This student has no linked account."}

def test_one_account_cannot_link_to_two_students(admin_client, school, make_user):
    u, other = make_user("s1@demo.test", role=Role.STUDENT), make_user("s2@demo.test", role=Role.STUDENT)
    s1, s2 = make_student(school, "DPS-0001"), make_student(school, "DPS-0002")
    admin_client.post(f"{STUDENTS}{s1.id}/link-account/", {"user": u.id}, format="json")
    assert admin_client.post(f"{STUDENTS}{s2.id}/link-account/", {"user": u.id}, format="json").data == {"detail": "This account is already linked to another student."}
    assert admin_client.post(f"{STUDENTS}{s1.id}/link-account/", {"user": other.id}, format="json").data == {"detail": "Unlink the current account first."}
    s2.refresh_from_db(); assert s2.user is None

def test_database_rejects_second_link(school, make_user):
    u = make_user("s1@demo.test", role=Role.STUDENT); make_student(school, "DPS-0001", user=u)
    with pytest.raises(IntegrityError):
        make_student(school, "DPS-0002", user=u)

@pytest.mark.parametrize("kind", ["other_school", "faculty_role"])
def test_link_requires_student_account_of_this_school(admin_client, school, other_school, make_user, kind):
    u = make_user("x@other.test", role=Role.STUDENT, school=other_school) if kind == "other_school" else make_user("t@demo.test")
    s = make_student(school)
    r = admin_client.post(f"{STUDENTS}{s.id}/link-account/", {"user": u.id}, format="json")
    assert r.status_code == 400 and "user" in r.data
    s.refresh_from_db(); assert s.user is None

def test_account_options_lists_unlinked_active_student_accounts(admin_client, school, other_school, make_user):
    make_student(school, user=make_user("s1@demo.test", role=Role.STUDENT))
    make_user("s2@demo.test", role=Role.STUDENT); make_user("s3@demo.test", role=Role.STUDENT, is_active=False)
    make_user("t@demo.test"); make_user("x@other.test", role=Role.STUDENT, school=other_school)
    assert [o["email"] for o in admin_client.get(f"{STUDENTS}account-options/").data] == ["s2@demo.test"]

def test_delete_enrolled_student_is_blocked(admin_client, school):
    s = make_student(school); enrol(s, make_section(make_year(school), make_grade(school)))
    r = admin_client.delete(f"{STUDENTS}{s.id}/")
    assert r.data == {"detail": "Can't delete this student. It is still used by: enrolments (1).", "used_by": {"enrollment": 1}}
    assert Student.objects.filter(pk=s.pk).exists() and not AuditLog.objects.filter(action="student.deleted").exists()

@pytest.mark.parametrize("method,suffix", [("get", ""), ("patch", ""), ("delete", ""), ("post", "link-account/"), ("post", "unlink-account/")])
def test_other_school_student_is_404(admin_client, other_school, method, suffix):
    victim = make_student(other_school)
    assert getattr(admin_client, method)(f"{STUDENTS}{victim.id}/{suffix}", {"full_name": "Hacked"}, format="json").status_code == 404
    victim.refresh_from_db(); assert victim.full_name == "Aung Myat"

@pytest.mark.parametrize("url", [STUDENTS, "/api/admin/enrollments/", f"{STUDENTS}account-options/"])
def test_signed_out_401_and_non_admin_403(api_client, make_user, url):
    assert api_client.get(url).status_code == 401
    c = APIClient(); c.force_login(make_user("t@demo.test"))
    assert c.get(url).status_code == 403

def test_admission_date_is_optional_and_audited(admin_client):
    r = admin_client.post(STUDENTS, {**STUDENT, "admission_date": "2026-05-20"}, format="json")
    assert r.data["admission_date"] == "2026-05-20"
    assert AuditLog.objects.get(action="student.created").changes["admission_date"] == [None, "2026-05-20"]
    assert admin_client.post(STUDENTS, {**STUDENT, "admission_no": "DPS-0002"}, format="json").data["admission_date"] is None

def test_embedded_enrollment_keeps_students_who_left(admin_client, school):
    a = make_section(make_year(school), make_grade(school))
    enrol(make_student(school), a, end_date=date(2026, 12, 15))
    row = admin_client.get(f"{STUDENTS}?section={a.id}").data["results"][0]
    assert row["enrollment"]["end_date"] == "2026-12-15"

def test_action_responses_carry_the_current_enrollment(admin_client, school, make_user):
    a = make_section(make_year(school), make_grade(school)); s = make_student(school); enrol(s, a, roll_no=4)
    u = make_user("s1@demo.test", role=Role.STUDENT)
    r = admin_client.post(f"{STUDENTS}{s.id}/link-account/", {"user": u.id}, format="json")
    assert r.status_code == 200 and (r.data["enrollment"]["section"], r.data["enrollment"]["roll_no"]) == (a.id, 4)

def test_status_must_be_known_and_foreign_year_gives_no_rows(admin_client, school, other_school):
    make_year(school); make_student(school)
    assert admin_client.get(f"{STUDENTS}?status=gone").data == {"status": ["Choose one of: active, inactive."]}
    r = admin_client.get(f"{STUDENTS}?academic_year={make_year(other_school).id}")
    assert r.status_code == 200 and r.data["count"] == 0

def test_link_refuses_an_inactive_account_and_options_are_ordered(admin_client, school, make_user):
    off = make_user("off@demo.test", role=Role.STUDENT, is_active=False)
    make_user("b@demo.test", role=Role.STUDENT, full_name="Zin Mar"); make_user("a@demo.test", role=Role.STUDENT, full_name="Aye Aye")
    r = admin_client.post(f"{STUDENTS}{make_student(school).id}/link-account/", {"user": off.id}, format="json")
    assert r.status_code == 400 and "user" in r.data
    assert [o["full_name"] for o in admin_client.get(f"{STUDENTS}account-options/").data] == ["Aye Aye", "Zin Mar"]

def test_schema_run_does_not_touch_the_school(school):
    view = StudentViewSet(); view.swagger_fake_view = True
    assert list(view.get_queryset()) == []
```

```python
# test_enrollments_api.py
ENROL = "/api/admin/enrollments/"

def two_years(school):
    year = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g5, g1 = make_grade(school), make_grade(school, "Grade 1", 1)
    return make_section(year, g5, "A"), make_section(year, g1, "A"), make_section(prev, g5, "A")

def test_enrol_takes_year_from_section_and_audits(admin_client, school):
    a, _, _ = two_years(school); s = make_student(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": s.id, "roll_no": 7}, format="json")
    assert r.status_code == 201 and (r.data["academic_year"], r.data["section_name"], r.data["roll_no"]) == (a.academic_year_id, "Grade 5 A", 7)
    assert AuditLog.objects.filter(action="enrollment.created").exists()

def test_student_enrolled_once_per_year(admin_client, school):
    a, b, old = two_years(school); s = make_student(school); enrol(s, a)
    assert admin_client.post(ENROL, {"section": b.id, "student": s.id}, format="json").data == {"student": ["This student is already enrolled in this year."]}
    assert admin_client.post(ENROL, {"section": old.id, "student": s.id}, format="json").status_code == 201

def test_duplicate_enrolment_race_returns_400_detail(admin_client, school, monkeypatch):
    a, _, _ = two_years(school); s = make_student(school); enrol(s, a)
    year = a.academic_year
    monkeypatch.setattr(EnrollmentSerializer, "validate", lambda self, attrs: {**attrs, "academic_year": year, "start_date": year.start_date})
    r = admin_client.post(ENROL, {"section": a.id, "student": s.id}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "This student is already enrolled in this year."}
    assert Enrollment.objects.count() == 1

def test_roll_no_unique_in_section(admin_client, school):
    a, _, _ = two_years(school); enrol(make_student(school, "DPS-0001"), a, roll_no=1)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school, "DPS-0002").id, "roll_no": 1}, format="json")
    assert r.data == {"roll_no": ["This roll number is already used in this section."]}

def test_change_section_only_within_the_same_year(admin_client, school):
    a, b, old = two_years(school); e = enrol(make_student(school), a)
    assert admin_client.patch(f"{ENROL}{e.id}/", {"section": b.id}, format="json").data["section_name"] == "Grade 1 A"
    assert AuditLog.objects.get(action="enrollment.updated").changes == {"section": [a.id, b.id]}
    assert admin_client.patch(f"{ENROL}{e.id}/", {"section": old.id}, format="json").data == {"section": ["Choose a section in the same academic year."]}

def test_inactive_student_cannot_be_enrolled(admin_client, school):
    a, _, _ = two_years(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school, is_active=False).id}, format="json")
    assert r.data == {"student": ["Activate this student before enrolling them."]}

def test_enrolment_rejects_other_school_student_or_section(admin_client, school, other_school):
    a, _, _ = two_years(school); foreign_section = make_section(make_year(other_school), make_grade(other_school))
    r1 = admin_client.post(ENROL, {"section": a.id, "student": make_student(other_school).id}, format="json")
    r2 = admin_client.post(ENROL, {"section": foreign_section.id, "student": make_student(school).id}, format="json")
    assert (r1.status_code, "student" in r1.data, r2.status_code, "section" in r2.data) == (400, True, 400, True)
    assert not Enrollment.objects.exists()

@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_other_school_enrolment_is_404(admin_client, other_school, method):
    victim = enrol(make_student(other_school), make_section(make_year(other_school), make_grade(other_school)), roll_no=3)
    assert getattr(admin_client, method)(f"{ENROL}{victim.id}/", {"roll_no": 9}, format="json").status_code == 404
    victim.refresh_from_db(); assert victim.roll_no == 3

def test_enrol_start_date_defaults(admin_client, school, monkeypatch):
    a, b, old = two_years(school)                       # current 2026–2027, previous 2025–2026
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    r1 = admin_client.post(ENROL, {"section": a.id, "student": make_student(school, "DPS-0001").id}, format="json")
    assert (r1.data["start_date"], r1.data["end_date"]) == ("2026-11-02", None)        # the year has started: today
    r2 = admin_client.post(ENROL, {"section": old.id, "student": make_student(school, "DPS-0002").id}, format="json")
    assert r2.data["start_date"] == "2025-06-01"                                        # today is outside that year: its start
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 5, 20))
    r3 = admin_client.post(ENROL, {"section": b.id, "student": make_student(school, "DPS-0003").id}, format="json")
    assert r3.data["start_date"] == "2026-06-01"                                        # the year hasn't started: its start
    assert AuditLog.objects.get(action="enrollment.created", target_id=str(r3.data["id"])).changes["start_date"] == [None, "2026-06-01"]

def test_roll_no_must_be_at_least_one(admin_client, school):
    a, _, _ = two_years(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school).id, "roll_no": 0}, format="json")
    assert r.status_code == 400 and "roll_no" in r.data

def test_inactive_student_can_still_be_marked_as_left(admin_client, school):
    a, _, _ = two_years(school); e = enrol(make_student(school), a)
    Student.objects.filter(pk=e.student_id).update(is_active=False)
    r = admin_client.patch(f"{ENROL}{e.id}/", {"end_date": "2027-01-15"}, format="json")
    assert r.status_code == 200 and r.data["end_date"] == "2027-01-15"          # the active check is create-only

@pytest.mark.parametrize("body,expected", [
    ({"start_date": "2026-05-31"}, {"start_date": ["Dates must be inside the academic year."]}),
    ({"start_date": "2026-06-01", "end_date": "2027-04-01"}, {"end_date": ["Dates must be inside the academic year."]}),
    ({"start_date": "2026-09-01", "end_date": "2026-08-31"}, {"end_date": ["The leaving date can't be before the start date."]}),
])
def test_enrolment_date_rules(admin_client, school, body, expected):
    a, _, _ = two_years(school)
    r = admin_client.post(ENROL, {"section": a.id, "student": make_student(school).id, **body}, format="json")
    assert r.status_code == 400 and r.data == expected and not Enrollment.objects.exists()

def test_same_day_leaving_is_allowed(admin_client, school):
    a, _, _ = two_years(school)
    body = {"section": a.id, "student": make_student(school).id, "start_date": "2026-09-01", "end_date": "2026-09-01"}
    assert admin_client.post(ENROL, body, format="json").status_code == 201

def test_mark_left_and_undo(admin_client, school):
    a, _, _ = two_years(school); e = enrol(make_student(school), a)
    r = admin_client.patch(f"{ENROL}{e.id}/", {"end_date": "2027-01-15"}, format="json")
    assert r.status_code == 200 and r.data["end_date"] == "2027-01-15"
    assert AuditLog.objects.get(action="enrollment.updated").changes == {"end_date": [None, "2027-01-15"]}
    assert admin_client.patch(f"{ENROL}{e.id}/", {"end_date": None}, format="json").data["end_date"] is None
    e.student.refresh_from_db(); assert e.student.is_active is True            # leaving doesn't deactivate the record

def test_patch_dates_are_checked_against_stored_values(admin_client, school):
    a, _, _ = two_years(school); e = enrol(make_student(school), a, start_date=date(2026, 9, 1))
    r = admin_client.patch(f"{ENROL}{e.id}/", {"end_date": "2026-08-01"}, format="json")
    assert r.data == {"end_date": ["The leaving date can't be before the start date."]}

def test_database_rejects_end_before_start(school):
    a = make_section(make_year(school), make_grade(school))
    with pytest.raises(IntegrityError):
        enrol(make_student(school), a, start_date=date(2026, 9, 1), end_date=date(2026, 8, 1))

def test_year_dates_cannot_shrink_past_its_enrolments(admin_client, school):
    a, _, _ = two_years(school); enrol(make_student(school), a, start_date=date(2026, 6, 1))
    r = admin_client.patch(f"/api/admin/academic-years/{a.academic_year_id}/", {"start_date": "2026-06-02"}, format="json")
    assert r.data == {"detail": "Some terms or enrolments fall outside these dates. Change them first."}

def test_enrolment_rows_carry_burmese_section_label(admin_client, school):
    year = make_year(school); sec = make_section(year, make_grade(school, name_my="ပဉ္စမတန်း"))
    e = enrol(make_student(school), sec)
    assert admin_client.get(f"{ENROL}{e.id}/").data["section_name_my"] == "ပဉ္စမတန်း A"
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_students_api.py tests/test_enrollments_api.py -v`. Expected: ImportError.
- [ ] **Step 3: Implement** the app, the models, the migration (`makemigrations students`), the services (including the `dates_exclude_records` extension), the serializers and the viewsets.
  - **If this runs long:** first pass: both models and the one migration, the factories, `StudentViewSet` with linking, and `test_students_api.py` (its embedded-enrolment tests only need the `Enrollment` model and `enrol`); commit (`"backend: student records and account linking API"`). Second pass: `EnrollmentSerializer` / `EnrollmentViewSet` with the date rules, the `dates_exclude_records` extension, and `test_enrollments_api.py`; commit again.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass, including the schema test.
- [ ] **Step 5: Commit.** `git commit -m "backend: student records, account linking and dated enrolment API"`

---

### Task 6: Student selectors, dashboard count, demo data, team guide

**Files:**
- Create: `backend/apps/students/selectors.py`, `backend/apps/accounts/management/commands/_demo_academics.py`
- Modify:
  - `backend/apps/accounts/api/dashboard.py`: `students` comes from `enrolled_student_count`
  - `backend/apps/accounts/management/commands/seed_demo.py`: add the E2E Test School and its three accounts (controller ruling), call `seed_academics` inside its transaction, and print one summary line
  - `backend/README.md`: the seed section
  - `docs/team-guide.md`: a new section 7a, "Academic data: use the helpers"
- Test: `backend/tests/test_student_selectors.py`, `backend/tests/test_seed_demo.py`, and the Part 2 dashboard test (in `backend/tests/test_audit_dashboard_api.py`; read the merged file for its exact name)

**Interfaces:**
- Consumes: Tasks 1–5 (including `sections_for_teacher`, `terms_for_year`, `current_academic_year`).
- Produces, in `apps/students/selectors.py`. Every one filters by school, and the year defaults to the current year (`.none()`, `None`, `False` or `0` when there's no year). Import `from django.utils import timezone` and call `timezone.localdate()` for today.
  - A private `_on_roll(enrollments: QuerySet[Enrollment], on_date: date | None) -> QuerySet[Enrollment]` keeps the date logic in one place:
    - `on_date=None`: the current list. `student__is_active=True` and (`end_date` null or `end_date >= today`). `start_date` is ignored.
    - `on_date=D`: `start_date <= D` and (`end_date` null or `end_date >= D`). `is_active` is ignored.
  - `current_enrollment(student, year=None) -> Enrollment | None`: any enrolment in the year, including one with an `end_date`.
  - `students_in_section(section, on_date=None) -> QuerySet[Student]`: `Student.objects.filter(pk__in=_on_roll(Enrollment(section=section, school=section.school), on_date).values("student"))`, annotated with `roll=Subquery(<that student's roll_no in this section>)` and ordered by `F("roll").asc(nulls_last=True)`, then `full_name`. (Ordering through the subquery avoids joining the student's other years' enrolments, which would duplicate rows.)
  - `students_in_grade(grade, year=None, on_date=None) -> QuerySet[Student]`: `Student.objects.filter(pk__in=_on_roll(Enrollment(school=grade.school, section__grade=grade, academic_year=year or current), on_date).values("student"))`, ordered by `full_name`, `admission_no`.
  - `admission_year(student) -> AcademicYear | None`: the `academic_year` of the student's enrolment with the earliest `academic_year.start_date` (filtered by `school=student.school`); None if never enrolled. It doesn't read `admission_date`.
  - `teacher_can_see_student(user, student, year=None) -> bool`: `student.school_id == user.school_id` and the student has an enrolment in the year whose section is in `sections_for_teacher(user, year)`. Dates and `is_active` are ignored, so a teacher can still see a student who left (for marks and history).
  - `students_for_teacher(user, year=None) -> QuerySet[Student]`: exactly the students for which `teacher_can_see_student` is True; `distinct()`, ordered by `full_name`, `admission_no`. For a class list, use `students_in_section`.
  - `student_for_user(user) -> Student | None`: `Student(user=user, school=user.school)`
  - `enrolled_student_count(school, year=None) -> int`: the number of students in `_on_roll(<the year's enrolments>, None)`, i.e. active and not left before today; 0 when there's no year.
- Produces `seed_academics(demo: School, north: School, e2e: School, teachers: list[User], student_users: list[User]) -> None`, idempotent through `update_or_create` on natural keys. Mark every Burmese name in the file with a `# Burmese: native review pending` comment.
  - **Demo, years:**
    - `"2025–2026"` (2025-06-01 – 2026-03-31)
    - `"2026–2027"` (2026-06-01 – 2027-03-31), set as the **only** current year (the others are unset first)
    - `name_my` stays blank on both (it shows the fallback).
  - **Demo, terms** in 2026–2027 (natural key: year + name):
    - `"Term 1"` / `"ပထမ စာသင်ကာလ"`, 2026-06-01 – 2026-09-30
    - `"Term 2"` / `"ဒုတိယ စာသင်ကာလ"`, 2026-10-01 – 2026-12-31
    - `"Term 3"` / `"တတိယ စာသင်ကာလ"`, 2027-01-01 – 2027-03-31
  - **Demo, grades:** KG (order 0) and Grade 1 to Grade 5 (orders 1–5). Sections A and B for each, in 2026–2027 only (12 sections).
    - `name_my`: KG `"သူငယ်တန်း"`, Grade 1 `"ပထမတန်း"`, Grade 2 `"ဒုတိယတန်း"`, Grade 3 `"တတိယတန်း"`, Grade 4 `"စတုတ္ထတန်း"`, Grade 5 `"ပဉ္စမတန်း"`. Section `name_my` stays blank.
  - **Demo, class teachers and rooms:** section *j* (in model order) gets `teachers[j % 4]` and `room = f"Room {101 + j}"`.
  - **Demo, subjects:** Myanmar MYA, English ENG, Mathematics MAT, Science SCI, Social Studies SOC, Art ART, Music MUS, Physical Education PE.
    - `name_my`: `"မြန်မာစာ"`, `"အင်္ဂလိပ်စာ"`, `"သင်္ချာ"`, `"သိပ္ပံ"`, `"လူမှုရေး"`, `"အနုပညာ"`, `"ဂီတ"`, `"ကာယပညာ"`, in that order.
  - **Demo, curriculum:** KG gets Myanmar, English, Mathematics, Art and Music. Grades 1–5 get all 8.
  - **Demo, teaching assignments:** every curriculum subject of every section gets a teacher (90 in total):
    - teacher1: Myanmar, Social Studies
    - teacher2: English, Art
    - teacher3: Mathematics, Music
    - teacher4: Science, Physical Education
  - **Demo, students:** 20 students, `DPS-0001` … `DPS-0020`.
    - The first 12 use the existing `STUDENT_NAMES` and are linked to `student1`–`student12`.
    - The other 8 have no login: Min Khant, Shwe Yi, Thant Zin, Ei Mon, Myo Min, Zin Mar, Lin Htet, Khin Lay.
    - Gender: `male` for even index *i*, `female` for odd.
    - Student *i* is enrolled in `sections[i % 12]` with `roll_no = i // 12 + 1`.
    - Enrolment `start_date`: 2026-06-01, except `DPS-0020` (*i* = 19), a mid-year joiner: 2026-11-02. No `end_date` (so the dashboard still shows 20).
    - `date_of_birth = date(2021 - grade.order, i % 12 + 1, 15)`.
    - `admission_date = date(2026, 5, 4 + i)` for *i* < 10; null for the rest.
  - **North:**
    - `"2026–2027"` as current, Grade 1 with section A, subjects Myanmar and English, and a curriculum with both
    - students `NDS-0001` "Kyaw Kyaw" and `NDS-0002` "Hla Hla", enrolled with roll numbers 1 and 2, `start_date` 2026-06-01
    - no terms, no Burmese names, no teaching assignments
  - **E2E Test School** (code `e2e`, controller ruling): only the year `"2026–2027"` (2026-06-01 – 2027-03-31), set as the only current year (others unset first, as for demo), so the e2e flow can set it current again after its own year. Nothing else.
  - **Accounts** (in `seed_demo.py`): the school "E2E Test School" (code `e2e`), plus `admin@e2e.zeeqwat.test` "E2E Admin" (school admin), `teacher@e2e.zeeqwat.test` "E2E Teacher" (faculty) and `student@e2e.zeeqwat.test` "E2E Student" (student), all with `DEMO_PASSWORD`. That makes 25 accounts in 3 schools.

- [ ] **Step 1: Write the failing tests.**

```python
# test_student_selectors.py
def test_current_enrollment_defaults_to_current_year(school):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade, s = make_grade(school), make_student(school)
    e_prev, e_cur = enrol(s, make_section(prev, grade)), enrol(s, make_section(cur, grade))
    assert current_enrollment(s) == e_cur and current_enrollment(s, year=prev) == e_prev

def test_students_in_section_active_only_by_roll_then_name(school):
    sec = make_section(make_year(school), make_grade(school))
    for no, name, roll, active in [("1", "Zaw", 2, True), ("2", "Aye", None, True), ("3", "Min", 1, True), ("4", "Off", 3, False)]:
        enrol(make_student(school, f"DPS-{no}", name, is_active=active), sec, roll_no=roll)
    assert [s.full_name for s in students_in_section(sec)] == ["Min", "Zaw", "Aye"]

def test_student_for_user(school, make_user):
    linked, free = make_user("s1@demo.test", role=Role.STUDENT), make_user("s2@demo.test", role=Role.STUDENT)
    s = make_student(school, user=linked)
    assert student_for_user(linked) == s and student_for_user(free) is None

def test_students_in_section_current_list_and_on_date(school, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    sec = make_section(make_year(school), make_grade(school))
    enrol(make_student(school, "DPS-1", "Aye"), sec)                                                   # from 1 Jun 2026
    enrol(make_student(school, "DPS-2", "Kyaw"), sec, start_date=date(2027, 1, 5))                     # joins later
    enrol(make_student(school, "DPS-3", "Mya"), sec, end_date=date(2026, 10, 31))                      # left before today
    enrol(make_student(school, "DPS-4", "Nu"), sec, end_date=date(2026, 11, 2))                        # leaves today: still on roll
    enrol(make_student(school, "DPS-5", "Off", is_active=False), sec, end_date=date(2026, 7, 31))    # left, then deactivated
    names = lambda **kw: [s.full_name for s in students_in_section(sec, **kw)]
    assert names() == ["Aye", "Kyaw", "Nu"]                          # no date: the current list; start dates ignored
    assert names(on_date=date(2026, 7, 1)) == ["Aye", "Mya", "Nu", "Off"]   # a date: who was on roll; is_active ignored
    assert names(on_date=date(2027, 1, 5)) == ["Aye", "Kyaw"]
    assert names(on_date=date(2026, 5, 31)) == []                    # before the year starts

def test_students_in_section_has_no_duplicates_across_years(school):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    s = make_student(school); sec = make_section(cur, make_grade(school))
    enrol(s, make_section(prev, make_grade(school, "Grade 4", 4)), roll_no=9); enrol(s, sec, roll_no=1)
    assert list(students_in_section(sec)) == [s]

def test_students_in_grade_across_sections(school, other_school, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    g5, g1 = make_grade(school), make_grade(school, "Grade 1", 1)
    enrol(make_student(school, "DPS-1", "Zaw"), make_section(cur, g5, "A"))
    enrol(make_student(school, "DPS-2", "Aye"), make_section(cur, g5, "B"))
    enrol(make_student(school, "DPS-3", "Min"), make_section(cur, g1, "A"))
    enrol(make_student(school, "DPS-4", "Old"), make_section(prev, g5, "A"))
    enrol(make_student(school, "DPS-5", "Left"), make_section(cur, g5, "C"), end_date=date(2026, 6, 30))
    names = lambda **kw: [s.full_name for s in students_in_grade(g5, **kw)]
    assert names() == ["Aye", "Zaw"]
    assert names(on_date=date(2026, 6, 15)) == ["Aye", "Left", "Zaw"]
    assert names(year=prev) == ["Old"]
    assert list(students_in_grade(make_grade(other_school))) == []      # no current year there

def test_admission_year_is_the_earliest_enrolment_year(school):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade, s = make_grade(school), make_student(school)
    assert admission_year(s) is None
    enrol(s, make_section(cur, grade)); assert admission_year(s) == cur
    enrol(s, make_section(prev, grade)); assert admission_year(s) == prev

def teacher_setup(school, make_user):
    t = make_user("t1@demo.test"); year, grade = make_year(school), make_grade(school)
    taught, homeroom, other = make_section(year, grade, "A"), make_section(year, grade, "B", class_teacher=t), make_section(year, grade, "C")
    assign(taught, make_subject(school), t)
    s_taught, s_home, s_other = (make_student(school, f"DPS-{i}", n) for i, n in [(1, "Aye"), (2, "Kyaw"), (3, "Mya")])
    enrol(s_taught, taught); enrol(s_home, homeroom); enrol(s_other, other)
    return t, s_taught, s_home, s_other

def test_teacher_sees_students_they_teach_or_are_class_teacher_of(school, make_user):
    t, s_taught, s_home, s_other = teacher_setup(school, make_user)
    assert [s.full_name for s in students_for_teacher(t)] == ["Aye", "Kyaw"]
    assert [teacher_can_see_student(t, s) for s in (s_taught, s_home, s_other)] == [True, True, False]

def test_teacher_access_keeps_students_who_left_and_follows_the_year(school, make_user):
    t, s_taught, _, _ = teacher_setup(school, make_user)
    Enrollment.objects.filter(student=s_taught).update(end_date=date(2026, 7, 31))
    assert teacher_can_see_student(t, s_taught) and s_taught in students_for_teacher(t)
    prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    assert not teacher_can_see_student(t, s_taught, year=prev) and list(students_for_teacher(t, year=prev)) == []

def test_teacher_access_never_crosses_schools(school, other_school, make_user):
    t, *_ = teacher_setup(school, make_user)
    foreign = make_student(other_school)
    # bad data the API would refuse: another school's section with this teacher as class teacher
    enrol(foreign, make_section(make_year(other_school), make_grade(other_school), class_teacher=t))
    assert not teacher_can_see_student(t, foreign) and foreign not in students_for_teacher(t)
```

```python
# Replaces Part 2's dashboard counting test
def test_dashboard_students_are_active_records_enrolled_this_year(admin_client, school, other_school, make_user, monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *a, **k: date(2026, 11, 2))
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade = make_grade(school); now, before = make_section(cur, grade), make_section(prev, grade)
    for i in range(3): enrol(make_student(school, f"DPS-{i}"), now)
    enrol(make_student(school, "DPS-6"), now, end_date=date(2026, 10, 31))   # left before today: not counted
    enrol(make_student(school, "DPS-8", is_active=False), now)     # inactive: not counted
    enrol(make_student(school, "DPS-9"), before)                   # last year only: not counted
    make_student(school, "DPS-7")                                  # not enrolled: not counted
    make_user("s@demo.test", role=Role.STUDENT)                    # a login is not a student record
    enrol(make_student(other_school), make_section(make_year(other_school), make_grade(other_school)))
    for i in range(2): make_user(f"f{i}@demo.test", role=Role.FACULTY)
    make_user("off@demo.test", role=Role.FACULTY, is_active=False)              # inactive teacher: not counted (Part 2 rule)
    make_user("x@other.test", role=Role.FACULTY, school=other_school)          # other school: not counted
    make_user("fin@demo.test", role=Role.FINANCE)
    assert admin_client.get("/api/admin/dashboard/summary/").data == {"students": 3, "teachers": 2, "staff": 2}

def test_dashboard_students_zero_without_current_year(admin_client, school):
    enrol(make_student(school), make_section(make_year(school, is_current=False), make_grade(school)))
    assert admin_client.get("/api/admin/dashboard/summary/").data["students"] == 0
```

```python
# test_seed_demo.py (add; update the idempotency test as shown)
def test_seed_demo_builds_academic_setup(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo, north = School.objects.get(code="demo"), School.objects.get(code="north")
    current = current_academic_year(demo)
    assert (current.name, current.start_date, current.end_date) == ("2026–2027", date(2026, 6, 1), date(2027, 3, 31))
    assert demo.academic_years.count() == 2
    assert list(Grade.objects.filter(school=demo).values_list("name", flat=True)) == ["KG", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5"]
    assert Section.objects.filter(academic_year=current).count() == 12 and Subject.objects.filter(school=demo).count() == 8
    assert (Student.objects.filter(school=demo).count(), Student.objects.filter(school=demo, user__isnull=False).count()) == (20, 12)
    assert Enrollment.objects.filter(academic_year=current).count() == 20
    assert TeachingAssignment.objects.filter(school=demo).count() == 90
    assert {a.teacher.email for a in TeachingAssignment.objects.all()} == {f"teacher{i}@demo.zeeqwat.test" for i in range(1, 5)}
    assert student_for_user(User.objects.get(email="student1@demo.zeeqwat.test")).full_name == "Aung Myat"
    assert enrolled_student_count(north) == 2

def test_seed_demo_adds_revision_data(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo, e2e = School.objects.get(code="demo"), School.objects.get(code="e2e")
    current = current_academic_year(demo)
    assert [(t.name, t.name_my, t.start_date, t.end_date) for t in terms_for_year(demo)] == [
        ("Term 1", "ပထမ စာသင်ကာလ", date(2026, 6, 1), date(2026, 9, 30)),
        ("Term 2", "ဒုတိယ စာသင်ကာလ", date(2026, 10, 1), date(2026, 12, 31)),
        ("Term 3", "တတိယ စာသင်ကာလ", date(2027, 1, 1), date(2027, 3, 31)),
    ]
    assert Grade.objects.get(school=demo, name="KG").name_my == "သူငယ်တန်း"
    assert Subject.objects.get(school=demo, code="MAT").name_my == "သင်္ချာ"
    assert not Section.objects.filter(academic_year=current, room="").exists()
    assert Enrollment.objects.get(academic_year=current, student__admission_no="DPS-0020").start_date == date(2026, 11, 2)
    assert Enrollment.objects.filter(academic_year=current, start_date=date(2026, 6, 1)).count() == 19
    assert Student.objects.filter(school=demo, admission_date__isnull=False).count() == 10
    assert current_academic_year(e2e).name == "2026–2027" and not Section.objects.filter(school=e2e).exists()
    assert User.objects.get(email="admin@e2e.zeeqwat.test").school == e2e

def test_seed_demo_is_idempotent(db, settings):
    settings.DEBUG = True
    call_command("seed_demo"); call_command("seed_demo")
    assert User.objects.count() == 25 and School.objects.count() == 3
    counts = (AcademicYear.objects.count(), Term.objects.count(), Section.objects.count(), Student.objects.count(),
              Enrollment.objects.count(), TeachingAssignment.objects.count())
    assert counts == (4, 3, 13, 22, 22, 90)

def test_seed_demo_restores_the_demo_current_year(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo = School.objects.get(code="demo")
    AcademicYear.objects.filter(school=demo).update(is_current=False)
    AcademicYear.objects.create(school=demo, name="E2E 1", start_date=date(2090, 6, 1), end_date=date(2091, 3, 31), is_current=True)
    call_command("seed_demo")
    assert current_academic_year(demo).name == "2026–2027"
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_student_selectors.py tests/test_seed_demo.py tests/test_audit_dashboard_api.py -v`. Expected: ImportError, and the dashboard counting test fails (it still counts student accounts).
- [ ] **Step 3: Implement** the selectors, the dashboard change, the E2E school accounts, `seed_academics`, and the extra seed output line: `Academic setup: demo 2 years, 3 terms, 12 sections, 8 subjects, 20 students; north 2 students; e2e 1 year.` The accounts line becomes `Seeded 25 demo accounts in 3 schools.`
- [ ] **Step 4: Document the helpers in `docs/team-guide.md` section 7a.**
  - List every helper with its signature, a one-line meaning, and a short example (`for a in teacher_assignments(request.user): ...`):
    - `apps.academics.selectors`: `current_academic_year(school)`, `current_term(school, on_date=None)`, `terms_for_year(school, year=None)`, `teacher_assignments(user, year=None)`, `sections_for_teacher(user, year=None)`, `assignment_for(user, section, subject)`
    - `apps.students.selectors`: `current_enrollment(student, year=None)`, `students_in_section(section, on_date=None)`, `students_in_grade(grade, year=None, on_date=None)`, `admission_year(student)`, `teacher_can_see_student(user, student, year=None)`, `students_for_teacher(user, year=None)`, `student_for_user(user)`, `enrolled_student_count(school, year=None)`
  - Explain the dates in four lines: what "on roll on a date" means; `students_in_section` / `students_in_grade` without a date (current list: active, not left, start ignored) and with a date (dates decide, `is_active` ignored); `end_date` is the last day at school; one enrolment per student per year, so a mid-year section change shows only the latest section (the audit log has the history).
  - State the teacher rule: a teacher's sections are those where they teach a subject or are the class teacher; `assignment_for` alone is per subject. Faculty examples: `get_object_or_404(sections_for_teacher(user), pk=id)` for a class; `assignment_for(user, section, subject)` or 404 for marks and homework; `teacher_can_see_student(user, student)` or 404 for one student.
  - State the display rule for Burmese names (show `name_my` / `display_name_my` / `subject_name_my` when the language is Burmese and it isn't blank, else the English one), and that `section.display_name` is "Grade 5 A".
  - Finance notes: bill a grade with `students_in_grade(grade, year)`; charge the admission fee when `admission_year(student) == year`; pro-rate with `enrollment.start_date` / `end_date`.
  - State the rule: "Don't query `academics`/`students` tables yourself for these questions; if you need a new question answered, ask the Admin owner to add a helper." Later modules that point at `Term` use `on_delete=PROTECT`.
  - Note that `AuditedSchoolViewSet` in `apps/schools/api_base.py` is available for audited, school-scoped CRUD.
- [ ] **Step 5: Run the full backend suite.** `.venv/Scripts/python -m pytest -v`. Expected: all pass, including the schema test.
- [ ] **Step 6: Commit.** `git commit -m "backend: student selectors, enrolled-student dashboard count, academic demo data, team guide helpers"`

---

# Track B: Frontend (branch `admin/academics-frontend`)

Track B can't call the new endpoints until Task 11: the dev servers serve the main checkout. Verify each task with `npm test && npx tsc --noEmit && npm run lint && npm run build`. Manual checks happen in Task 11.

**Display rule, every Track B task:** every year, term, grade, section and subject name on screen (tables, cards, chips, selects, grid headers, aria-labels, modal titles) goes through `localName(...)` with `useLocale()`. Never render `name`, `display_name`, `grade_name`, `subject_name` or `section_name` directly. The one carve-out (contract): a management table or form for the record itself may show both names side by side (e.g. the subject list's Name column with `name_my` below it; the student table's name, which is a person's name and not covered by the rule).

**Errors, every Track B form:** server errors go through `apiErrorToFieldErrors`. Any field error for a field the form doesn't show (e.g. `student` or `academic_year` in the enrolment modals) is shown as the form-level error. Known contract messages are translated through `academicMessageKey`; DRF's own default messages stay as sent (known limitation).

**URL state:** pages that keep filters, tabs or the page number in the URL use Part 2's `useUrlFilters` / `readPage` (`hooks/use-url-filters.ts`) and wrap the page in a `<Suspense>` boundary, as `app/admin/users/page.tsx` does.

### Task 7: Types, services, form schemas, helpers and shared strings

**Files:**
- Modify: `frontend/types/api.ts`, `frontend/lib/audit-format.ts` (`AUDIT_ACTIONS`, `AUDIT_FIELDS`), `frontend/messages/en.json`, `frontend/messages/my.json`, `docs/i18n.md`
- Create: `frontend/services/academics.ts`, `frontend/services/students.ts`, `frontend/lib/academic-forms.ts`, `frontend/lib/academic-helpers.ts`
- Test: `frontend/lib/academic-forms.test.ts`, `frontend/lib/academic-helpers.test.ts`, `frontend/lib/audit-format.test.ts` (it pins `AUDIT_ACTIONS` exactly: update the pinned list to include every new action value)

**Interfaces:**
- Consumes: the **API contract**; `apiFetch`, `ApiError`, `ensureCsrf`, `getCookie`, `Paginated`; Part 2's services pattern (`services/admin-users.ts`) and the dashboard summary query key.
- Produces, types (exactly the contract shapes):
  - `AcademicYear`, `Term`, `Grade`, `Section`, `Subject`, `CurriculumEntry`, `CurriculumSet`, `TeachingAssignment`
  - every `name_my` is `string` (never null); dates are `string` (`"YYYY-MM-DD"`); nullable dates are `string | null`. The revision adds:
    - `AcademicYear.name_my`, `Grade.name_my`, `Subject.name_my`
    - `Term { id: number; academic_year: number; name: string; name_my: string; start_date: string; end_date: string }`
    - `Section.name_my`, `Section.room`, `Section.display_name_my`, `Section.grade_name_my: string`, `Section.class_teacher_is_active: boolean | null`
    - `CurriculumEntry.subject_name_my`; `TeachingAssignment.section_name_my`, `TeachingAssignment.subject_name_my`, `TeachingAssignment.teacher_is_active: boolean`
    - `Student.admission_date: string | null`
    - `StudentEnrollmentSummary` and `Enrollment`: `section_name_my: string; start_date: string; end_date: string | null`
  - `PersonOption { id: number; full_name: string; email: string }`
  - `Gender = "male" | "female" | "other"`
  - `StudentEnrollmentSummary`, `Student` (`user: PersonOption | null; enrollment: StudentEnrollmentSummary | null`), `Enrollment`
  - `ProtectedErrorBody { detail: string; used_by: Record<string, number> }`
- Produces, `services/academics.ts`:
  - `ACADEMICS_KEY = ["academics"]`
  - `type RecordResource = "academic-years" | "terms" | "grades" | "sections" | "subjects" | "teaching-assignments" | "students" | "enrollments"`
  - List hooks build their query strings with `listQueryString` (from `lib/academic-helpers.ts`).
  - List hooks:
    - `useAcademicYears()`, `useGrades()`, `useSubjects()`
    - `useTerms(params: { academic_year?: number }, enabled = true)`
    - `useSections(params: { academic_year?: number; grade?: number })`
    - `useCurriculum(params: { academic_year?: number; grade?: number })`
    - `useTeachingAssignments(params: { academic_year?: number; section?: number; teacher?: number })`
    - `useTeacherOptions()`
  - Mutations (each calls `ensureCsrf()` when there's no `csrftoken` cookie, and on success invalidates `["academics"]`, `["students"]` and the dashboard summary key):
    - `useSaveRecord<T>(resource: RecordResource)`: mutation `{ id?: number; data: object }` → POST `/api/admin/<resource>/` or PATCH `/api/admin/<resource>/<id>/`
    - `useDeleteRecord(resource: RecordResource)`: mutation `id: number`
    - `useSetCurrentYear()`: mutation `id`
    - `useSetCurriculum()`: mutation `CurriculumSet`
- Produces, `services/students.ts`:
  - `STUDENTS_KEY = ["students"]`; the page size is `DRF_PAGE_SIZE` from `lib/api.ts` (don't add a second constant)
  - `useStudents(params: { search?: string; academic_year?: number; grade?: number; section?: number; status?: "active" | "inactive"; page?: number })`, with `keepPreviousData`
  - `useStudent(id: number | null)`: detail without `academic_year`, so its `enrollment` is the current year's
  - `useAccountOptions(enabled: boolean)`
  - `useLinkAccount()` (mutation `{ id, user }`), `useUnlinkAccount()` (mutation `id`)
- Produces, `lib/academic-forms.ts`. Error messages are keys under `admin.academics.errors`.
  - Every `name_my` below is trimmed, default `""`, with the contract's max length (`tooLong`).
  - `yearSchema`:
    - `name` trimmed, 1–20 (`required` / `tooLong`); `name_my` at most 40
    - `start_date` and `end_date` are `z.iso.date()` (`invalidDate`)
    - refine: end after start, path `end_date`, `endBeforeStart`
  - `termSchema`: `name` 1–50; `name_my` at most 100; `start_date`, `end_date` ISO dates; the same end-after-start refine. "Inside the year" and "no overlap" are checked by the server only.
  - `gradeSchema`: `name` 1–50; `name_my` at most 100; `order` an int 0–999 (`invalidNumber`).
  - `sectionSchema`: `name` 1–20; `name_my` at most 40; `room` trimmed, at most 30, default `""`; `grade` a positive int; `class_teacher: number | null`.
  - `subjectSchema`: `name` 1–100; `name_my` at most 150; `code` at most 20, default `""`.
  - `studentSchema`:
    - `admission_no` 1–30; `full_name` 1–150; `name_my` at most 150, optional
    - `date_of_birth`: ISO date, not after today (`dobInFuture`)
    - `gender`: an enum of the three values
    - `admission_date`: `""` or missing → `null`; otherwise an ISO date (`invalidDate`)
    - `is_active`: boolean, default true
  - `enrollmentSchema`: `section` a positive int; `roll_no` an int 1–32767 or null/optional (`invalidNumber`); `start_date` a required ISO date (`invalidDate`; the form pre-fills it).
  - `leaveSchema`: `end_date` a required ISO date (`invalidDate`).
- Produces, `lib/academic-helpers.ts`:
  - `defaultYearId(years: AcademicYear[]): number | undefined`: the current year, else the latest `start_date`, else undefined.
  - `type SetupStep = "year" | "grade" | "section" | "subject" | "curriculum"`
  - `setupStep(counts: { years: number; grades: number; sections: number; subjects: number; curriculum: number }): SetupStep | null`: the first zero count, in that order.
  - `academicMessageKey(message: string): string | undefined`: exact contract message → key from the messages table.
  - `usedByEntries(err: unknown): { key: string; count: number }[] | null`: from an `ApiError` 400 whose data has `used_by`, ordered `term, section, curriculumentry, teachingassignment, enrollment`, with any other key appended after them in the order received (callers show an unknown key as-is).
  - `localName(en: string, my: string | null | undefined, locale: string): string`: the **display rule**. Returns `my` when `locale === "my"` and `my` isn't blank after trimming; otherwise `en`. Every screen calls it with `useLocale()` from next-intl: `localName(g.name, g.name_my, locale)`, `localName(s.display_name, s.display_name_my, locale)`, `localName(s.grade_name, s.grade_name_my, locale)`, `localName(row.subject_name, row.subject_name_my, locale)`, `localName(e.section_name, e.section_name_my, locale)`.
  - `defaultEnrolmentStart(year: { start_date: string; end_date: string }, today: string): string`: the contract default. `today` if `year.start_date <= today <= year.end_date`, else `year.start_date`. Callers pass the browser's local date as `YYYY-MM-DD` (`new Date().toLocaleDateString("en-CA")`).
  - `defaultLeaveDate(enrollment: { start_date: string; end_date: string | null }, year: { end_date: string }, today: string): string`: the stored `end_date` if set; otherwise `today` clamped into `[enrollment.start_date, year.end_date]` (so the pre-filled date is always valid).
  - `allocationRows(curriculum: CurriculumEntry[], assignments: TeachingAssignment[]): { subject: number; subject_name: string; subject_name_my: string; assignment: TeachingAssignment | null }[]`: in curriculum order.
  - `toggleId(ids: number[], id: number): number[]`: adds or removes, and returns the ids sorted ascending.
  - `listQueryString(params: Record<string, string | number | undefined>): string`: drops empty values and `page` 1, trims strings, and keeps insertion order. It exists because the existing `filtersQueryString` (`hooks/use-url-filters.ts`) would write `undefined` values as the text "undefined": implement it as "drop `undefined` keys, then call `filtersQueryString`".
- Produces, strings (en + my):
  - `admin.academics.messages.<key>` for every contract message
  - `admin.academics.errors.{required,tooLong,invalidDate,endBeforeStart,invalidNumber,dobInFuture}`
  - `admin.academics.usedBy.{term,section,curriculumentry,teachingassignment,enrollment}` with `{count}`
  - `admin.academics.deleteBlocked` ("Can't delete this. It is still used by: {list}")
  - `admin.academics.gender.{male,female,other}`
  - an audit label for every new action value, placed where Part 2 keeps audit labels (mirror Part 2's handling of dotted values); if Part 2's audit page has a hard-coded action filter list, add the new values there too. (Merged Part 2: labels under `audit.actions.*`, filter list `AUDIT_ACTIONS` in `lib/audit-format.ts`.)
  - a label under `audit.fields.*` for every contract "Audit `changes` keys" entry that Part 2 doesn't already label, and the key added to `AUDIT_FIELDS` in `lib/audit-format.ts`, so the audit page never shows a raw field name. (`full_name` already exists.)
  - **Strings for the revision** (Tasks 8–10 use them; Task 7 adds them all, in en + my):

    | Key | English | Burmese |
    |---|---|---|
    | `admin.academics.fields.nameMy` | Name in Burmese | မြန်မာအမည် |
    | `admin.academics.fields.room` | Room | အခန်း |
    | `admin.academics.terms.action` | Terms | စာသင်ကာလများ |
    | `admin.academics.terms.title` | Terms of {year} | {year} ၏ စာသင်ကာလများ |
    | `admin.academics.terms.empty` | No terms yet. A year can run without terms. | စာသင်ကာလ မရှိသေးပါ။ စာသင်ကာလ မခွဲဘဲလည်း ပညာသင်နှစ်ကို အသုံးပြုနိုင်ပါသည်။ |
    | `admin.academics.terms.add` | Add term | စာသင်ကာလ ထည့်မည် |
    | `admin.academics.terms.edit` | Edit term | စာသင်ကာလ ပြင်မည် |
    | `admin.academics.terms.delete` | Delete term | စာသင်ကာလ ဖျက်မည် |
    | `admin.academics.terms.deleteConfirm` | Delete {name}? | {name} ကို ဖျက်မည်လား။ |
    | `admin.academics.terms.name` | Term name | စာသင်ကာလ အမည် |
    | `admin.academics.terms.start` | Start date | စတင်သည့်ရက် |
    | `admin.academics.terms.end` | End date | ပြီးဆုံးသည့်ရက် |
    | `admin.academics.terms.back` | Back to terms | စာသင်ကာလများသို့ ပြန်သွားမည် |
    | `admin.academics.usedBy.term` | terms ({count}) | စာသင်ကာလ ({count}) ခု |
    | `admin.students.fields.admissionDate` | Admission date | ကျောင်းဝင်သည့်ရက် |
    | `admin.students.enrol.startDate` | Start date | ကျောင်းစတက်သည့်ရက် |
    | `admin.students.enrol.startDateHint` | The first day in this class. | ဤအတန်းတွင် စတင်တက်ရောက်သည့် ပထမဆုံးနေ့ ဖြစ်ပါသည်။ |
    | `admin.students.enrol.inClassFrom` | In this class from {date} | {date} မှစ၍ ဤအတန်းတွင် ရှိပါသည် |
    | `admin.students.leave.action` | Mark as left | ကျောင်းထွက်ကြောင်း မှတ်မည် |
    | `admin.students.leave.editAction` | Change leaving date | ကျောင်းထွက်ရက် ပြင်မည် |
    | `admin.students.leave.title` | Left school | ကျောင်းထွက်ခြင်း |
    | `admin.students.leave.date` | Left school on | ကျောင်းထွက်သည့်ရက် |
    | `admin.students.leave.hint` | The last day the student attended. The student record and class history are kept. | ကျောင်းသား နောက်ဆုံး တက်ရောက်ခဲ့သည့်နေ့ ဖြစ်ပါသည်။ ကျောင်းသားမှတ်တမ်းနှင့် အတန်းမှတ်တမ်းကို ဆက်လက် သိမ်းထားပါမည်။ |
    | `admin.students.leave.save` | Save leaving date | ကျောင်းထွက်ရက် သိမ်းမည် |
    | `admin.students.leave.clear` | Clear leaving date | ကျောင်းထွက်ရက် ဖယ်ရှားမည် |
    | `admin.students.leftBadge` | Left {date} | {date} တွင် ကျောင်းထွက် |
    | `admin.students.leavesBadge` | Leaves {date} | {date} တွင် ကျောင်းထွက်မည် |
    | `admin.academics.teacherInactive` | Teacher inactive | ဆရာ/ဆရာမ အကောင့် ပိတ်ထားသည် |
    | `audit.actions.term.created` | Term created | စာသင်ကာလ ထည့်သွင်းခြင်း |
    | `audit.actions.term.updated` | Term updated | စာသင်ကာလ ပြင်ဆင်ခြင်း |
    | `audit.actions.term.deleted` | Term deleted | စာသင်ကာလ ဖျက်ခြင်း |
    | `audit.fields.name_my` | Name in Burmese | မြန်မာအမည် |
    | `audit.fields.room` | Room | အခန်း |
    | `audit.fields.start_date` | Start date | စတင်သည့်ရက် |
    | `audit.fields.end_date` | End date | ပြီးဆုံးသည့်ရက် |
    | `audit.fields.admission_date` | Admission date | ကျောင်းဝင်သည့်ရက် |
    | `admin.academics.messages.outsideYear` | Dates must be inside the academic year. | ရက်စွဲများသည် ပညာသင်နှစ်အတွင်း ဖြစ်ရပါမည်။ |
    | `admin.academics.messages.termNameTaken` | This year already has a term with this name. | ဤပညာသင်နှစ်တွင် ဤအမည်ဖြင့် စာသင်ကာလ ရှိပြီးဖြစ်ပါသည်။ |
    | `admin.academics.messages.termOverlap` | This term overlaps another term in this year. | ဤစာသင်ကာလသည် ယခုနှစ်ရှိ အခြားစာသင်ကာလနှင့် ရက်ချင်း ထပ်နေပါသည်။ |
    | `admin.academics.messages.leftBeforeStart` | The leaving date can't be before the start date. | ကျောင်းထွက်ရက်သည် ကျောင်းစတက်သည့်ရက်ထက် စော၍ မရပါ။ |
    | `admin.academics.messages.yearDatesExcludeRecords` | Some terms or enrolments fall outside these dates. Change them first. | စာသင်ကာလ သို့မဟုတ် ကျောင်းအပ်နှံမှု အချို့သည် ဤရက်စွဲများ၏ အပြင်ဘက်တွင် ရှိနေပါသည်။ ၎င်းတို့ကို အရင် ပြင်ပါ။ |

    "Name in Burmese" and "Room" fields pass `optional` to `FormInput`, which adds `common.optional`, so they read "Name in Burmese (optional)" / "မြန်မာအမည် (မထည့်လည်း ရပါသည်)". If Part 2's audit labels for `start_date`/`end_date`-style keys already exist, keep Part 2's wording.
- Produces, glossary additions to `docs/i18n.md`, each also added to "Please check":
  - Academic year ပညာသင်နှစ်
  - Current (badge) လက်ရှိ
  - Grade အတန်း
  - Section အတန်းခွဲ
  - Class teacher အတန်းပိုင်ဆရာ/ဆရာမ
  - Subject ဘာသာရပ်
  - Curriculum သင်ရိုးညွှန်းတမ်း
  - Teacher allocation ဆရာ/ဆရာမ တာဝန်ခွဲဝေမှု
  - Student record ကျောင်းသားမှတ်တမ်း
  - Admission number ကျောင်းဝင်အမှတ်
  - Roll number ခုံနံပါတ်
  - Enrolment ကျောင်းအပ်နှံမှု
  - Date of birth မွေးသက္ကရာဇ်
  - Name in Burmese မြန်မာအမည်
  - Link account / Unlink: အကောင့် ချိတ်ဆက်မည် / ချိတ်ဆက်မှု ဖြုတ်မည်
  - Term စာသင်ကာလ (is this how Myanmar private schools name a term?)
  - Room အခန်း
  - Admission date ကျောင်းဝင်သည့်ရက်
  - Enrolment start date ကျောင်းစတက်သည့်ရက်
  - Left school on / Mark as left: ကျောင်းထွက်သည့်ရက် / ကျောင်းထွက်ကြောင်း မှတ်မည်
  - "Please check" only (not glossary): every Burmese string in the "Strings for the revision" table above, listed by key, especially `terms.empty`, `leave.hint`, `leftBadge` / `leavesBadge`, `teacherInactive` and the five new messages
  - "Please check" only (not glossary): the demo data's Burmese names in `backend/apps/accounts/management/commands/_demo_academics.py`: grades သူငယ်တန်း, ပထမတန်း … ပဉ္စမတန်း; subjects မြန်မာစာ, အင်္ဂလိပ်စာ, သင်္ချာ, သိပ္ပံ, လူမှုရေး, အနုပညာ, ဂီတ, ကာယပညာ; terms ပထမ / ဒုတိယ / တတိယ စာသင်ကာလ

- [ ] **Step 1: Write the failing tests.**

```ts
// academic-forms.test.ts
const YEAR = { name: "2026–2027", start_date: "2026-06-01", end_date: "2027-03-31" };
expect(yearSchema.safeParse(YEAR).success).toBe(true);
const backwards = yearSchema.safeParse({ ...YEAR, start_date: "2027-03-31", end_date: "2026-06-01" });
expect(backwards.error?.issues[0]).toMatchObject({ path: ["end_date"], message: "endBeforeStart" });
expect(yearSchema.safeParse({ ...YEAR, name: " " }).error?.issues[0].message).toBe("required");

const STUDENT = { admission_no: "DPS-0001", full_name: "Aung Myat", date_of_birth: "2016-04-12", gender: "male" };
expect(studentSchema.safeParse(STUDENT).success).toBe(true);
expect(studentSchema.safeParse({ ...STUDENT, date_of_birth: "2999-01-01" }).error?.issues[0].message).toBe("dobInFuture");
expect(studentSchema.safeParse({ ...STUDENT, gender: "x" }).success).toBe(false);
expect(subjectSchema.parse({ name: "Art" })).toEqual({ name: "Art", name_my: "", code: "" });
expect(enrollmentSchema.safeParse({ section: 3, start_date: "2026-06-01" }).success).toBe(true);
expect(enrollmentSchema.safeParse({ section: 3, start_date: "2026-06-01", roll_no: 0 }).error?.issues[0].message).toBe("invalidNumber");
expect(enrollmentSchema.safeParse({ section: 3, start_date: "" }).error?.issues[0].message).toBe("invalidDate");
expect(gradeSchema.safeParse({ name: "KG", order: 1000 }).success).toBe(false);

const TERM = { name: "Term 1", start_date: "2026-06-01", end_date: "2026-09-30" };
expect(termSchema.parse(TERM)).toEqual({ ...TERM, name_my: "" });
expect(termSchema.safeParse({ ...TERM, end_date: "2026-06-01" }).error?.issues[0]).toMatchObject({ path: ["end_date"], message: "endBeforeStart" });
expect(gradeSchema.parse({ name: "KG", order: 0, name_my: " သူငယ်တန်း " }).name_my).toBe("သူငယ်တန်း");
expect(yearSchema.safeParse({ ...YEAR, name_my: "x".repeat(41) }).error?.issues[0].message).toBe("tooLong");
expect(sectionSchema.parse({ name: "A", grade: 5, class_teacher: null }).room).toBe("");
expect(sectionSchema.safeParse({ name: "A", grade: 5, class_teacher: null, room: "x".repeat(31) }).success).toBe(false);
expect(studentSchema.parse({ ...STUDENT, admission_date: "" }).admission_date).toBeNull();
expect(studentSchema.safeParse({ ...STUDENT, admission_date: "20-05-2026" }).error?.issues[0].message).toBe("invalidDate");
expect(leaveSchema.safeParse({ end_date: "2027-01-15" }).success).toBe(true);
expect(leaveSchema.safeParse({ end_date: "" }).success).toBe(false);
```

```ts
// academic-helpers.test.ts
const y = (id: number, start_date: string, is_current = false) => ({ id, name: `Y${id}`, name_my: "", start_date, end_date: "2099-01-01", is_current });
expect(defaultYearId([y(1, "2025-06-01"), y(2, "2026-06-01")])).toBe(2);
expect(defaultYearId([y(1, "2025-06-01", true), y(2, "2026-06-01")])).toBe(1);
expect(defaultYearId([])).toBeUndefined();

const all = { years: 1, grades: 1, sections: 1, subjects: 1, curriculum: 1 };
expect(setupStep({ ...all, years: 0, grades: 0 })).toBe("year");
expect(setupStep({ ...all, sections: 0 })).toBe("section");
expect(setupStep(all)).toBeNull();

expect(academicMessageKey("You can't delete the current academic year.")).toBe("deleteCurrentYear");
expect(academicMessageKey("This student is already enrolled in this year.")).toBe("alreadyEnrolled");
expect(academicMessageKey("Something else.")).toBeUndefined();

expect(usedByEntries(new ApiError(400, { detail: "x", used_by: { enrollment: 20, section: 2 } })))
  .toEqual([{ key: "section", count: 2 }, { key: "enrollment", count: 20 }]);
expect(usedByEntries(new ApiError(400, { detail: "x" }))).toBeNull();

const cur = [
  { id: 1, academic_year: 9, grade: 5, subject: 40, subject_name: "English", subject_name_my: "အင်္ဂလိပ်စာ" },
  { id: 2, academic_year: 9, grade: 5, subject: 50, subject_name: "Mathematics", subject_name_my: "သင်္ချာ" },
];
const maths = { id: 7, academic_year: 9, section: 3, subject: 50, teacher: 11, section_name: "Grade 5 A", section_name_my: "ပဉ္စမတန်း A",
  subject_name: "Mathematics", subject_name_my: "သင်္ချာ", teacher_name: "U Min Thu", teacher_is_active: true };
expect(allocationRows(cur, [maths])).toEqual([
  { subject: 40, subject_name: "English", subject_name_my: "အင်္ဂလိပ်စာ", assignment: null },
  { subject: 50, subject_name: "Mathematics", subject_name_my: "သင်္ချာ", assignment: maths },
]);

expect(localName("Grade 5", "ပဉ္စမတန်း", "my")).toBe("ပဉ္စမတန်း");
expect(localName("Grade 5", " ", "my")).toBe("Grade 5");
expect(localName("Grade 5", "ပဉ္စမတန်း", "en")).toBe("Grade 5");
const yr = { start_date: "2026-06-01", end_date: "2027-03-31" };
expect(defaultEnrolmentStart(yr, "2026-11-02")).toBe("2026-11-02");
expect(defaultEnrolmentStart(yr, "2026-05-20")).toBe("2026-06-01");
expect(defaultEnrolmentStart(yr, "2027-04-01")).toBe("2026-06-01");
expect(defaultEnrolmentStart(yr, "2027-03-31")).toBe("2027-03-31");
expect(defaultLeaveDate({ start_date: "2090-07-01", end_date: null }, { end_date: "2091-03-31" }, "2026-12-27")).toBe("2090-07-01");
expect(defaultLeaveDate({ start_date: "2026-06-01", end_date: null }, yr, "2027-05-01")).toBe("2027-03-31");
expect(defaultLeaveDate({ start_date: "2026-06-01", end_date: null }, yr, "2026-11-02")).toBe("2026-11-02");
expect(defaultLeaveDate({ start_date: "2026-06-01", end_date: "2027-01-15" }, yr, "2026-11-02")).toBe("2027-01-15");
expect(usedByEntries(new ApiError(400, { detail: "x", used_by: { examresult: 4, term: 1 } })))
  .toEqual([{ key: "term", count: 1 }, { key: "examresult", count: 4 }]);
expect(usedByEntries(new ApiError(400, { detail: "x", used_by: { section: 2, term: 3 } })))
  .toEqual([{ key: "term", count: 3 }, { key: "section", count: 2 }]);
expect(academicMessageKey("This term overlaps another term in this year.")).toBe("termOverlap");
expect(academicMessageKey("Dates must be inside the academic year.")).toBe("outsideYear");
expect(toggleId([5, 2], 3)).toEqual([2, 3, 5]);
expect(toggleId([2, 3, 5], 3)).toEqual([2, 5]);

expect(listQueryString({ academic_year: 3, grade: undefined, search: " Aye ", page: 1 })).toBe("?academic_year=3&search=Aye");
expect(listQueryString({ page: 2 })).toBe("?page=2");
expect(listQueryString({})).toBe("");
```

- [ ] **Step 2: Run the tests to verify they fail.** `npm test`. Expected: FAIL (modules don't exist).
- [ ] **Step 3: Implement** the types, services, schemas, helpers, strings and glossary.
- [ ] **Step 4: Run the checks.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass, including `messages-parity.test.ts`.
- [ ] **Step 5: Commit.** `git commit -m "frontend: academic types, services, form schemas, helpers and shared strings"`

---

### Task 8: Academics page: Years, and Grades & sections

**Files:**
- Create:
  - `frontend/app/admin/academics/page.tsx`
  - `frontend/app/admin/academics/{YearsTab,YearFormModal,TermsModal,ClassesTab,GradeFormModal,SectionFormModal}.tsx`
  - `frontend/components/academics/{YearSelect,SetupEmptyState,DeleteRecordModal}.tsx`
- Modify: `frontend/messages/en.json`, `frontend/messages/my.json`

**Interfaces:**
- Consumes: Task 7 (hooks incl. `useTerms`, schemas incl. `termSchema`, `defaultYearId`, `setupStep`, `academicMessageKey`, `usedByEntries`, `localName`); Part 2's `DataTable`, `Modal`, `FormInput`, `ToneBadge`, `EmptyState`, `Loading` and `apiErrorToFieldErrors`; shadcn `Tabs`.
- Produces:
  - `YearSelect({ years: AcademicYear[]; value: number | undefined; onChange: (id: number) => void; label: string })`: a native-styled select with "(current)" after the current year's name (the name through `localName`).
  - `TermsModal({ year: AcademicYear; open: boolean; onOpenChange: (open: boolean) => void })`: one `Modal` with three views, so no dialog opens on top of another:
    - **list:** title `terms.title`; a small table (Name, Start, End) from `useTerms({ academic_year: year.id }, open)`, sorted as the API returns it; Edit and Delete per row; "Add term"; `terms.empty` when there are none
    - **form:** add or edit with `termSchema` (name, Name in Burmese (optional), start date, end date); POST `academic_year: year.id` on add, PATCH without `academic_year` on edit; server errors on fields through `apiErrorToFieldErrors` + `academicMessageKey` (`outsideYear`, `termOverlap`, `termNameTaken`); "Back to terms"
    - **delete:** `terms.deleteConfirm`; any error shown through `academicMessageKey`
  - `SetupEmptyState({ step: SetupStep })`: the translated title and description for that step ("Create an academic year first", …). Its action button goes to the right tab: `?tab=years|classes|subjects`.
  - `DeleteRecordModal({ open, onOpenChange, title: string, onConfirm: () => Promise<void> })`:
    - confirms the delete
    - on a protected error, shows `admin.academics.deleteBlocked`, with `{list}` built from `usedByEntries` and `usedBy.<key>` labels
    - shows any other `detail` through `academicMessageKey`
  - The page keeps state in the URL: `?tab=years|classes|subjects|allocation` (default `years`) and `?year=<id>` (default `defaultYearId`), through `useUrlFilters` inside a `<Suspense>` boundary. Tabs 2–4 show `YearSelect` above their content. Until Task 9 exists, tabs 3–4 render a placeholder `EmptyState`.

- [ ] **Step 1: Implement the page shell and both tabs.**
  - **Page:** the title reuses `nav.academics` ("Academics"). The tabs list scrolls horizontally in its own container on phones.
  - **Years tab:** a table with Name, Start, End and Status (`ToneBadge` success "Current" on the current year), plus row actions:
    - Edit (`YearFormModal`: name, Name in Burmese (optional), start, end)
    - Terms (`TermsModal`)
    - Set as current (hidden on the current year), with a confirm modal: "Students, classes and teachers will use {name} as the current year."
    - Delete (`DeleteRecordModal`; a year with terms shows "terms (n)" in the blocked list)
    - A date change refused with `yearDatesExcludeRecords` shows that message in the form.
    - With no years: the "Create an academic year first" `EmptyState` with a create button.
  - **Grades & sections tab:**
    - grades in order, each as a card with Edit and Delete, and its sections for the selected year as chips or rows showing the section label (`localName(display_name, display_name_my)`), the class teacher name (with a warning `ToneBadge` "Teacher inactive" (`admin.academics.teacherInactive`) when `class_teacher_is_active === false`) and the room when set, with Edit and Delete
    - "Add grade" and an "Add section" button per grade
    - `GradeFormModal` fields: name, Name in Burmese (optional), order
    - `SectionFormModal` fields: name, Name in Burmese (optional), room (optional), and class teacher (from `useTeacherOptions`, with a "None" option); the grade and year are fixed from context and sent only on create (they're read-only after create). When editing a section whose class teacher is inactive, that teacher is added to the select as the current value (marked "Teacher inactive"), so re-saving without changing it works (the API accepts the unchanged teacher).
    - empty states come from `setupStep` (no year → year step; no grades → grade step)
  - **Errors:** form errors go through `apiErrorToFieldErrors`, with every message translated through `academicMessageKey` when it's known.
- [ ] **Step 2: Add the strings** for both tabs in en + my (natural Burmese, glossary terms). The revision strings (terms, Name in Burmese, room) already exist from Task 7.
  - **If this runs long:** after the page shell, the shared components, the Years tab and `TermsModal` pass Step 3's checks, commit (`"frontend: academic management page shell, years and terms"`), then do the Grades & sections tab and commit again.
- [ ] **Step 3: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass, and `/admin/academics` is listed as a static route in the build output.
- [ ] **Step 4: Commit.** `git commit -m "frontend: academic management page with years (and terms) and grades & sections tabs"`

---

### Task 9: Academics page: Subjects & curriculum, and Teacher allocation

**Files:**
- Create: `frontend/app/admin/academics/{SubjectsTab,SubjectFormModal,CurriculumGrid,AllocationTab}.tsx`
- Modify: `frontend/app/admin/academics/page.tsx`, `frontend/messages/en.json`, `frontend/messages/my.json`

**Interfaces:**
- Consumes: Tasks 7–8 (`useSubjects`, `useCurriculum`, `useSetCurriculum`, `useSections`, `useTeachingAssignments`, `useTeacherOptions`, `useSaveRecord`, `useDeleteRecord`, `allocationRows`, `toggleId`, `localName`, `SetupEmptyState`, `DeleteRecordModal`).
- Produces: `CurriculumGrid({ yearId: number; grades: Grade[]; subjects: Subject[]; entries: CurriculumEntry[] })`.

- [ ] **Step 1: Implement the Subjects & curriculum tab.**
  - **Subject list:** a table with Name (with `name_my` below it when set) and Code, plus Add, Edit and Delete. `SubjectFormModal` fields: name, Name in Burmese (optional), code.
  - **`CurriculumGrid`:** rows are grades, columns are subjects, with one labelled checkbox per cell (`aria-label` "{subject} for {grade}"). Grade and subject names go through `localName`.
    - Each grade tracks its own changed set (`toggleId`).
    - One "Save changes" button sends `PUT curriculum/` for each changed grade, in grade order. It stops at the first error and shows it, translated (e.g. `curriculumHasTeachers`).
    - The grid scrolls in its own container, with a sticky grade column.
  - **Empty states:** no subjects → subject step; no grades → grade step.
- [ ] **Step 2: Implement the Teacher allocation tab.**
  - A section select (sections of the selected year) shows `allocationRows(curriculum for the section's grade, assignments for the section)`.
  - Each row has the subject name (`localName(subject_name, subject_name_my)`) and a teacher select (`useTeacherOptions`, plus "Not assigned"). On change:
    - no assignment yet → POST
    - a different teacher → PATCH
    - "Not assigned" → DELETE
  - Show a per-row saving state and an inline translated error.
  - **Teacher inactive (controller ruling):** a row whose `assignment.teacher_is_active` is false shows a warning `ToneBadge` "Teacher inactive" (`admin.academics.teacherInactive`) next to the select, and the select shows that teacher as its current value even though `teacher-options/` doesn't list them. Above the rows, the section's class teacher is shown with the same badge when `class_teacher_is_active === false`.
  - **Empty states:** no sections → section step; the grade has no curriculum → "Choose the subjects for {grade} first", with a link to `?tab=subjects`.
- [ ] **Step 3: Add the strings** in en + my.
- [ ] **Step 4: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "frontend: subjects & curriculum grid and teacher allocation tabs"`

---

### Task 10: Students page, and the sidebar marks both sections built

**Files:**
- Create: `frontend/app/admin/students/page.tsx`, `frontend/app/admin/students/{StudentFormModal,EnrolModal,LeaveSchoolModal,LinkAccountModal}.tsx`
- Modify:
  - `frontend/lib/admin-nav.ts`: `students` and `academics` get `built: true`
  - `frontend/lib/admin-nav.test.ts`
  - `frontend/e2e/foundation.spec.ts`: 12 → **10** unbuilt sections (the count and the loop bound)
  - `frontend/messages/en.json`, `frontend/messages/my.json`
- Test: `frontend/lib/admin-nav.test.ts`

**Interfaces:**
- Consumes: Tasks 7–8 (`useStudents`, `useStudent`, `useAccountOptions`, `useLinkAccount`, `useUnlinkAccount`, `useSaveRecord("students" | "enrollments")`, `useDeleteRecord`, `useAcademicYears`, `useGrades`, `useSections`, `studentSchema`, `enrollmentSchema`, `leaveSchema`, `localName`, `defaultEnrolmentStart`, `YearSelect`, `DeleteRecordModal`); Part 2's `DataTable`, `SearchBar`, `Pagination`, `ToneBadge`, `Modal`, `FormInput`, `EmptyState`.
- Produces: the `/admin/students` page.

- [ ] **Step 1: Update the failing nav test.**

```ts
it("marks the dashboard, users, students and academics as built", () => {
  expect(ADMIN_NAV.filter((i) => i.built).map((i) => i.key)).toEqual(["dashboard", "users", "students", "academics"]);
});
```

- [ ] **Step 2: Run it to verify it fails.** `npm test -- admin-nav`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Header:** the title reuses `nav.students` ("Students"), plus a "Create student" button.
  - **Filters:** `SearchBar` (300 ms debounce); `YearSelect` (default: the current year); grade; section (sections for the chosen year and grade); status (All / Active / Inactive). Changing a filter resets to page 1. Filters and the page live in the URL through `useUrlFilters` (page wrapped in `<Suspense>`); `Pagination` uses `DRF_PAGE_SIZE`.
  - **Table:** Admission no.; Name (with `name_my` below it when set); Class (`localName(enrollment.section_name, enrollment.section_name_my)`, or "Not enrolled"; when `enrollment.end_date` is set, a neutral `ToneBadge` showing `leftBadge` ("Left {date}"), or `leavesBadge` ("Leaves {date}") when the date is after today); Roll no.; Login (email, or "No login"); Status (`ToneBadge` success "Active" / neutral "Inactive"). `Pagination` sits below it.
  - **Empty states:** a filtered list with no rows → "No students match these filters". No students at all → "Create your first student".
  - **Row click** opens a detail `Modal` (data from `useStudent(id)`). It shows the admission date when set and, when enrolled, `enrol.inClassFrom` with the start date (and `leftBadge` / `leavesBadge` when there's an `end_date`). Actions:
    - **Edit:** `StudentFormModal`; `is_active` is a checkbox there; admission date (optional) is a date input.
    - **Enrol / Change section:** `EnrolModal`, for the **current year** only. "Enrol" is hidden for an inactive student (the API refuses it with `studentInactive`); "Change section" stays available for an existing enrolment:
      - the section select lists the current year's sections (labels through `localName`), plus an optional roll number and the start date (`enrol.startDate`, hint `enrol.startDateHint`)
      - the start date is pre-filled: the enrolment's `start_date` when changing section, else `defaultEnrolmentStart(currentYear, today)`
      - if `student.enrollment` exists → PATCH that enrolment (`section, roll_no, start_date`), otherwise POST (`section, student, roll_no, start_date`)
      - if there's no current year → a "Set a current academic year first" message, linking to `/admin/academics`
    - **Mark as left** (`leave.action`; `leave.editAction` when an `end_date` is already set), shown only when the student has a current-year enrolment: `LeaveSchoolModal` with one date field (`leave.date`, hint `leave.hint`, `leaveSchema`), pre-filled with `defaultLeaveDate(enrollment, currentYear, today)` (the stored `end_date`, else today clamped into the enrolment's start and the year's end). It works for inactive students too. "Save leaving date" sends PATCH `{end_date}`; "Clear leaving date" (only when set) sends PATCH `{end_date: null}`. Errors such as `outsideYear` and `leftBeforeStart` show on the field. It doesn't touch `is_active`. There is no withdrawal or transfer workflow.
    - **Link account:** `LinkAccountModal`, a picker from `useAccountOptions`. With no options: "No unlinked student accounts. Create one in Users", linking to `/admin/users`.
    - **Unlink account:** a confirm modal.
    - **Delete:** `DeleteRecordModal`.
  - **Errors:** all server errors are translated through `academicMessageKey`. In `EnrolModal` and `LeaveSchoolModal`, errors on fields the modal doesn't show (`student`, e.g. `alreadyEnrolled` / `studentInactive`, and `academic_year`) appear as the form-level error, never silently dropped.
  - **If this runs long:** once the list, filters and `StudentFormModal` pass Step 5's checks, commit (`"frontend: student list and student form"`), then do the detail modal with enrol, leave and link, and commit again.
- [ ] **Step 4: Add the strings** in en + my. The revision strings (admission date, start date, leaving) already exist from Task 7.
- [ ] **Step 5: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 6: Commit.** `git commit -m "frontend: student management page with dated enrolment, leaving date and account linking"`

---

# Integration

### Task 11: Merge tracks, end-to-end tests, demo data check, PR 3

**Files:**
- Create: `frontend/e2e/academic-setup.spec.ts`
- Modify: `frontend/e2e/user-management.spec.ts` (Part 2): the dashboard students assertion becomes at least **20**; the root `README.md` status line (Admin slice 3 built), as Part 2 did

- [ ] **Step 1: Merge both tracks into `dev/admin`.**

```bash
git checkout dev/admin && git pull
git merge --no-ff admin/academics-backend && git merge --no-ff admin/academics-frontend
```

  The tracks touch separate folders, so there should be no conflicts. If there are any, resolve them by keeping both sides.
- [ ] **Step 2: Migrate and reseed** the dev database (this doesn't touch the running servers).
  - Run `cd backend && .venv/Scripts/python manage.py migrate && .venv/Scripts/python manage.py seed_demo`.
  - Expected: two migrations applied, and the seed prints `Seeded 25 demo accounts in 3 schools.` and `Academic setup: demo 2 years, 3 terms, 12 sections, 8 subjects, 20 students; north 2 students; e2e 1 year.`
- [ ] **Step 3: Manual check** as `admin@demo.zeeqwat.test`:
  - the dashboard shows 20 students
  - `/admin/academics`: every tab shows the seeded data; "Terms" on 2026–2027 lists Term 1–3; sections show their rooms
  - `/admin/students`: 20 rows across 1 page of 20, and the grade filter works
  - switching to Burmese leaves no English text on either page, and grade and subject names show in Burmese (sections read e.g. "ပဉ္စမတန်း A")
- [ ] **Step 4: Write `academic-setup.spec.ts`.**
  - **Conventions:**
    - Sign in the way `foundation.spec.ts` does, with the right password the first time.
    - Make every name unique per run with `const RUN = Date.now().toString().slice(-6)`.
    - Send API calls through `page.request` with the `X-CSRFToken` header taken from the `csrftoken` cookie.
  - **`admin runs the academic setup flow`**, as the E2E Test School admin `admin@e2e.zeeqwat.test` (controller ruling: Demo Private School stays untouched), wrapped in `try/finally`:
    1. Years tab: create year `E2E ${RUN}` (2090-06-01 – 2091-03-31) and set it as current; the "Current" badge moves to it.
    2. Terms: open "Terms" on that year and add `Term 1` (2090-06-01 – 2090-10-31); it appears in the list.
    3. Grades & sections: add grade `E2E Grade ${RUN}` (order 99), then section "A", with class teacher E2E Teacher and room `R-${RUN}`.
    4. Subjects & curriculum: add subject `E2E Subject ${RUN}`, tick it for the new grade, and save.
    5. Teacher allocation: pick section `E2E Grade ${RUN} A` and assign E2E Teacher to the subject.
    6. Through the API: create a student-role user `e2e-student-${RUN}@e2e.zeeqwat.test`.
    7. Students: create student `E2E-${RUN}` / `E2E Student ${RUN}`, enrol them in the new section with roll number 1 and start date 2090-07-01, and link the new account. The row shows the class and the email; the detail shows "In this class from" with that date.
    8. Mark them as left on 2091-01-15. The row shows the "Left" badge, and `GET /api/admin/enrollments/?section=<id>` returns `end_date: "2091-01-15"`.
    - **`finally`:**
      - set "2026–2027" as current again through the API
      - delete, through the API and in this order: the enrolment, the teaching assignment, the curriculum (PUT `subjects: []`), the section, the grade, the subject, the student, the term and the year
      - deactivate the e2e user
      - if the flow failed before an id was known, find the record through the list endpoints by its `RUN` name (e.g. `grades/` name `E2E Grade ${RUN}`, `students/?search=E2E-${RUN}`); skip what doesn't exist
  - **`north admin sees none of the demo school's students`:** as `admin@north.zeeqwat.test`, `/admin/students` lists exactly the 2 north students, and searching "Aung Myat" finds no rows.
  - **`academic pages work on a phone`** (`test.use({ viewport: { width: 390, height: 844 } })`), as the demo admin, read-only (it changes nothing):
    - `/admin/academics` and `/admin/students` have no page-level horizontal scroll (the same `fitsWidth` check as in the foundation spec)
    - the tabs and the "Create student" button are reachable, and the button is 40 px tall
- [ ] **Step 5: Run the e2e suite.** With the user's servers running: `cd frontend && npm run e2e`.
  - Expected: all specs pass (foundation with 10 unbuilt sections, user management, academic setup).
  - Afterwards, `GET /api/admin/academic-years/` as the E2E admin still shows "2026–2027" as current, with no `E2E` rows, and Demo Private School's data is unchanged.
- [ ] **Step 6: Run the full check.** Backend `.venv/Scripts/python -m pytest`; frontend `npm test && npx tsc --noEmit && npm run lint && npm run build && npm run e2e`. Expected: all green, with no warnings.
- [ ] **Step 7: Commit and push.**

```bash
git add frontend/e2e README.md && git commit -m "test: academic setup end-to-end tests"
git push
gh pr create --base main --head dev/admin --title "Admin: academic setup, student records, enrolment and read helpers" --body "<summary, screenshots (desktop + 390 px), test results, the team-guide helper section; ends with the Claude Code line>"
```

  Don't merge it; the Git lead decides after review.
