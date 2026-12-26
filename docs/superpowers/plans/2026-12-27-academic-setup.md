# Admin Slice 3 (Academic Setup and Student Records) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the school admin academic years, grades, sections, subjects, curriculum, teacher allocation, student records (with an optional linked login) and enrolment. Give teammates small read helpers so their modules use real, school-isolated academic data.

**Architecture:**
- Two new Django apps:
  - `backend/apps/academics/`: years, grades, sections, subjects, curriculum, teaching assignments and their selectors.
  - `backend/apps/students/`: student records, enrolment and their selectors.
- CRUD runs through one shared base viewset, `AuditedSchoolViewSet`. It scopes every view to the user's school, writes the audit log, and turns blocked deletes and database races into `400 {"detail": ...}`.
- The frontend adds two admin pages, `/admin/academics` (four tabs) and `/admin/students`. Both reuse Part 2's shared components.
- The work runs as two parallel tracks against the **API contract** below, then one integration task merges them.

**Tech Stack:**
- Backend: Django 5.2 + DRF 3.16, PostgreSQL 17 (partial unique constraints), drf-spectacular. Tests: pytest + pytest-django.
- Frontend: Next.js 16.5.3 App Router, TanStack Query, React Hook Form + Zod 4, next-intl, shadcn/ui `Tabs`. Tests: Vitest and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-academic-setup-design.md`

## Global Constraints

The "Rules added during Part 1" block at the start of Part 2 in `docs/superpowers/plans/2026-12-26-admin-foundation.md` also binds this plan.

**Git and parallel tracks**
- Start only after Part 2 (User Management) is merged into `dev/admin`.
- **Track A (backend, Tasks 1→2→3→4→5→6, sequential):**
  - branch `admin/academics-backend`, in its own git worktree
  - touches only `backend/` and `docs/team-guide.md`
- **Track B (frontend, Tasks 7→8→9→10, sequential):**
  - branch `admin/academics-frontend`, in its own git worktree
  - touches only `frontend/` and `docs/i18n.md`
  - builds against the **API contract** section, never against Track A's code
- **Both tracks start together.**
- **Task 11** merges both into `dev/admin`, runs the e2e suite, and opens PR 3.
  - If PR 2 (`dev/admin` → `main`) is still open at that point, merge into a new branch `admin/academic-setup` instead. Move it into `dev/admin` only after PR 2 merges, so PR 2 doesn't grow.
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
2. **An id from another school, or of the wrong kind, in a related field** (teacher, class teacher, section, subject, student, linked account).
   - Expected: 400, nothing saved.
   - Tests: Task 3 `test_class_teacher_must_be_active_faculty_of_this_school`; Task 4 `test_teacher_must_be_active_faculty_of_this_school`; Task 5 `test_link_requires_student_account_of_this_school` and `test_enrolment_rejects_other_school_student_or_section`.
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

## API contract (both tracks build against this)

**Conventions**
- Everything is under `/api/admin/`, school admins only.
- Updates are **PATCH**; there is no PUT, except `curriculum/`.
- Delete returns **204**.
- **Lists:** DRF envelope `{count, next, previous, results}`.
  - Reference lists (years, grades, sections, subjects, curriculum, teaching assignments) use page size **200**, so the screens can read one page.
  - Students and enrolments use the default page size **20** and accept `?page=`.
  - `teacher-options/` and `students/account-options/` are **plain arrays**, not paginated.
- **Errors:**
  - field errors: `400 {"<field>": ["<msg>"]}`
  - business rules and database races: `400 {"detail": "<msg>"}`
  - blocked delete: `400 {"detail": "Can't delete this <verbose name>. It is still used by: <plural> (<n>), ...", "used_by": {"<model>": n}}`
    - `<model>` is one of `section`, `curriculumentry`, `teachingassignment`, `enrollment`.
    - Example: `{"detail": "Can't delete this academic year. It is still used by: sections (2).", "used_by": {"section": 2}}`
  - non-integer filter value: `400 {"<param>": ["Enter a whole number."]}`
- Dates are `"YYYY-MM-DD"`. Year names use an en dash: `"2026–2027"`.

**Endpoints**

| Endpoint | Fields / body | Notes |
|---|---|---|
| `academic-years/` CRUD | `{id, name, start_date, end_date, is_current}`; writable: `name, start_date, end_date` | Order `-start_date`. `is_current` is read-only; it changes only through `set-current`. |
| `POST academic-years/{id}/set-current/` | no body → 200 year | Unsets the school's other years. Already current → 200, no audit entry. |
| `grades/` CRUD | `{id, name, order}` | Order `order, name`. |
| `sections/?academic_year=&grade=` CRUD | `{id, academic_year, grade, name, class_teacher, grade_name, class_teacher_name, display_name}`; writable: `academic_year, grade, name, class_teacher` (id or null) | Order by grade order, grade name, then section name. `display_name` = `"Grade 5 A"`. `class_teacher` must be an active (`is_active`) faculty user of this school. |
| `subjects/` CRUD | `{id, name, code}` (`code` may be `""`) | Order `name`. |
| `GET curriculum/?academic_year=&grade=` | rows `{id, academic_year, grade, subject, subject_name}` | Order by grade order, then subject name. |
| `PUT curriculum/` | `{academic_year, grade, subjects: [ids]}` → 200 `{academic_year, grade, subjects: [sorted ids]}` | Replaces the set. |
| `teaching-assignments/?academic_year=&section=&teacher=` CRUD | `{id, academic_year, section, subject, teacher, section_name, subject_name, teacher_name}`; writable: `section, subject, teacher` | `academic_year` is read-only, taken from the section. Order by section, then subject name. |
| `GET teacher-options/` | `[{id, full_name, email}]` | Active faculty of this school, ordered by `full_name`. |
| `students/?search=&grade=&section=&academic_year=&status=&page=` CRUD | `{id, admission_no, full_name, name_my, date_of_birth, gender, is_active, user, enrollment}`; writable: `admission_no, full_name, name_my, date_of_birth, gender, is_active` | Details below the table. |
| `POST students/{id}/link-account/` | `{user}` → 200 student | |
| `POST students/{id}/unlink-account/` | no body → 200 student | |
| `GET students/account-options/` | `[{id, full_name, email}]` | Active student-role users of this school that aren't linked to a student. |
| `enrollments/?academic_year=&section=` CRUD | `{id, academic_year, section, student, roll_no, section_name, student_name}`; create: `section, student, roll_no` (int ≥ 1 or null); PATCH: `section, roll_no` | `academic_year` is read-only, taken from the section; `student` is read-only on PATCH. Order by section, then roll number, then name. |
| `GET dashboard/summary/` (Part 2) | `{students, teachers, staff}` | **Changes here:** `students` = active student records enrolled in the current year (0 if no current year). |

**Students endpoint details**
- `gender` is `male`, `female` or `other`.
- `user` is `{id, email, full_name}` or null.
- `enrollment` is `{id, academic_year, section, section_name, grade, roll_no}` or null. It is the student's enrolment in `?academic_year=` (default: the current year), on list and detail.
- Filters:
  - `search`: icontains on admission number, full name or Burmese name
  - `grade` and `section`: enrolled in that grade or section in the selected year
  - `status`: `active` or `inactive`
- Order: `full_name`, then `admission_no`.

**Exact messages.** The frontend maps each one to the key `admin.academics.messages.<key>` (Task 7).

| Message | Returned as | Key |
|---|---|---|
| An academic year with this name already exists. | `name` / `detail` (race) | `yearNameTaken` |
| End date must be after the start date. | `end_date` | `endBeforeStart` |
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
- `grade.created|updated|deleted`
- `section.created|updated|deleted`
- `subject.created|updated|deleted`
- `curriculum.updated`
- `teaching_assignment.created|updated|deleted`
- `student.created|updated|deleted|account_linked|account_unlinked`
- `enrollment.created|updated|deleted`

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
backend/apps/academics/                  models, admin, serializers, services (set_current_year, set_curriculum),
                                         api (viewsets + CurriculumView + TeacherOptionsView), selectors
backend/apps/students/                   models, admin, serializers, services (link/unlink), api, selectors
backend/apps/accounts/management/commands/_demo_academics.py   seed_academics() used by seed_demo
backend/tests/academic_factories.py      make_year, make_grade, make_section, make_subject, add_curriculum,
                                         assign, make_student, enrol
frontend/types/api.ts                    + academic types
frontend/services/academics.ts           list hooks, useSaveRecord, useDeleteRecord, curriculum, options
frontend/services/students.ts            students list/detail, link/unlink, account options
frontend/lib/academic-forms.ts           Zod schemas for every form
frontend/lib/academic-helpers.ts         defaultYearId, setupStep, academicMessageKey, usedByEntries,
                                         allocationRows, toggleId, listQueryString
frontend/components/academics/           YearSelect, SetupEmptyState, DeleteRecordModal (also used by /admin/students)
frontend/app/admin/academics/            page (tabs) + one file per tab + form modals
frontend/app/admin/students/             page + StudentFormModal, EnrolModal, LinkAccountModal
frontend/e2e/academic-setup.spec.ts      setup flow, phone check, isolation
```

Test factories (`tests/academic_factories.py`, imported like Part 2's `helpers`, e.g. `from academic_factories import make_year`):
- `make_year(school, name="2026–2027", start=date(2026, 6, 1), end=date(2027, 3, 31), is_current=True)`
- `make_grade(school, name="Grade 5", order=5)`
- `make_section(year, grade, name="A", class_teacher=None)`
- `make_subject(school, name="Mathematics", code="MAT")`
- `add_curriculum(year, grade, *subjects)`
- `assign(section, subject, teacher)`: added in Task 4
- `make_student(school, admission_no="DPS-0001", full_name="Aung Myat", is_active=True, user=None)`: added in Task 5
- `enrol(student, section, roll_no=None)`: added in Task 5

Each factory takes `school` from its parent where it has one.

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
  - The `school` related names are `academic_years`, `grades`, `sections`, `subjects`, `curriculum_entries` and `teaching_assignments`. Task 5 adds `students` and `enrollments`.
  - `AcademicYear(school, name: Char(20), start_date, end_date, is_current: bool=False)`
    - ordering `["-start_date"]`; `verbose_name = "academic year"`
    - constraints:
      - `academic_year_name_unique` on `(school, name)`
      - `one_current_year_per_school`: `UniqueConstraint(fields=["school"], condition=Q(is_current=True))`
      - `academic_year_start_before_end`: `CheckConstraint(condition=Q(start_date__lt=F("end_date")))`
  - `Grade(school, name: Char(50), order: PositiveSmallInteger=0)`
    - ordering `["order", "name"]`
    - constraint `grade_name_unique` on `(school, name)`
  - `Section(school, academic_year→"sections", grade→"sections", name: Char(20), class_teacher: User null → "class_sections")`
    - ordering `["grade__order", "grade__name", "name"]`
    - constraint `section_unique_in_year` on `(academic_year, grade, name)`
    - property `display_name -> str`: `f"{grade.name} {name}"`
  - `Subject(school, name: Char(100), code: Char(20, blank=True))`
    - ordering `["name"]`
    - constraints:
      - `subject_name_unique` on `(school, name)`
      - `subject_code_unique` on `(school, code)` with `condition=~Q(code="")`
  - `CurriculumEntry(school, academic_year→"curriculum", grade→"curriculum", subject→"curriculum")`
    - `verbose_name_plural = "curriculum entries"`
    - constraint `curriculum_entry_unique` on `(academic_year, grade, subject)`
  - `TeachingAssignment(school, academic_year→"teaching_assignments", section→"teaching_assignments", subject→"teaching_assignments", teacher: User → "teaching_assignments")`
    - constraint `one_teacher_per_section_subject` on `(section, subject)`
  - All six models are registered in Django admin with `list_filter = ["school"]`.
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
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_academic_models.py -v`. Expected: ImportError (`apps.academics` doesn't exist).
- [ ] **Step 3: Implement the app, the models and the factories, then run `makemigrations academics`.**
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass, including the existing suite and the `spectacular --fail-on-warn` test.
- [ ] **Step 5: Commit.** `git commit -m "backend: academic year, grade, section, subject, curriculum and teaching assignment models"`

---

### Task 2: Audited base viewset, academic years and grades API

**Files:**
- Create: `backend/apps/schools/api_base.py`, `backend/apps/academics/{serializers,services,api}.py`
- Modify: `backend/apps/audit/models.py` (every audit value from the contract; `action` has no `choices`, so there's no migration), `backend/config/urls.py` (register on Part 2's `SimpleRouter` at `api/admin/`; read the merged file first)
- Test: `backend/tests/test_years_grades_api.py`

**Interfaces:**
- Consumes: `SchoolScopedMixin`, `IsSchoolAdmin`, `record_audit`, `diff_fields`, `get_client_ip`, `AuditAction`; Task 1 models.
- Produces, in `apps/schools/api_base.py`:
  - `class RuleError(Exception)`: `__init__(self, message: str, extra: dict | None = None)`.
  - `RuleErrorMixin`: overrides `handle_exception` to turn a `RuleError` into `Response({"detail": message, **extra}, status=400)`.
  - `ReferencePagination(PageNumberPagination)`: `page_size = 200`.
  - `int_param(request, name: str) -> int | None`
    - returns None when the parameter is absent or empty
    - raises DRF `ValidationError({name: ["Enter a whole number."]})` for a non-integer
  - `SchoolScopedSerializer(serializers.ModelSerializer)`: in `__init__`, sets `self.fields[name].queryset = qs` for each item of `self.school_querysets(school)`, where `school = self.context["request"].user.school`. Subclasses override `school_querysets(self, school) -> dict[str, QuerySet]`.
  - `protected_detail(instance, exc: ProtectedError) -> dict`
    - counts `exc.protected_objects` by `_meta.model_name`
    - `detail` lists each referrer as `verbose_name_plural (n)` in the order `section, curriculumentry, teachingassignment, enrollment`
    - shape exactly as in the contract
  - `AuditedSchoolViewSet(SchoolScopedMixin, RuleErrorMixin, viewsets.ModelViewSet)`
    - class attributes:
      - `permission_classes = [IsSchoolAdmin]`
      - `http_method_names = ["get", "post", "patch", "delete", "head", "options"]`
      - `audit_name: str`, e.g. `"grade"`; actions are `f"{audit_name}.created"` and so on
      - `audit_fields: tuple[str, ...]`
      - `integrity_messages: dict[str, str]`: constraint name → contract message
    - `snapshot(instance) -> dict`: `{field: value}` for `audit_fields`, with FKs as ids (`attname`)
    - `perform_create` / `perform_update`:
      - wrap in `transaction.atomic()` and call `super()` (the mixin saves with the user's school)
      - audit `[None, v]` per field on create, `diff_fields(before, after)` on update (skipped if empty)
      - catch `IntegrityError` **outside** the atomic block, so the savepoint has rolled back. One whose text names a key of `integrity_messages` becomes `RuleError(message)`; any other is re-raised.
    - `perform_destroy`: in `transaction.atomic()`, record `<name>.deleted` with `[v, None]` per field *before* `instance.delete()`. Catch `ProtectedError` outside the atomic block, so the audit entry rolls back, and raise `RuleError(d["detail"], {"used_by": d["used_by"]})`, where `d = protected_detail(instance, exc)`.
- Produces, in `apps/academics`:
  - `set_current_year(*, actor, year: AcademicYear, ip: str | None = None) -> AcademicYear`
    - `transaction.atomic()`; first `School.objects.select_for_update().get(pk=year.school_id)`
    - if the year is already current, return it with no audit
    - otherwise unset the school's other years, set this one, and audit `academic_year.set_current` with `changes={"is_current": [False, True]}`
  - `AcademicYearSerializer`, `GradeSerializer` (contract fields; uniqueness and date checks in `validate()`, comparing against `self.instance` on PATCH).
  - `AcademicYearViewSet` (prefix `academic-years`):
    - `ReferencePagination`
    - `@action POST set-current/`
    - `perform_destroy` raises `RuleError("You can't delete the current academic year.")` for the current year
  - `GradeViewSet` (prefix `grades`).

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
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_years_grades_api.py -v`. Expected: 404 on every route.
- [ ] **Step 3: Implement** `api_base.py`, the audit values, the service, the serializers, the viewsets and the router registration. Views pass `ip=get_client_ip(request)` to `record_audit` and to services.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: audited school viewset base, academic years and grades API"`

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
  - `PersonOptionSerializer`: `id, full_name, email`. Task 5 reuses it.
  - Section, subject and curriculum serializers:
    - `SectionSerializer`
      - scoped querysets: `academic_year` and `grade` to the school; `class_teacher` to `eligible_teachers(school)`
      - audit fields: `academic_year, grade, name, class_teacher`
    - `SubjectSerializer`
    - `CurriculumEntrySerializer` (list rows)
    - `CurriculumSetSerializer` (PUT body; `subjects` is a `PrimaryKeyRelatedField(many=True)` scoped to the school)
  - `SectionViewSet` (prefix `sections`) and `SubjectViewSet` (prefix `subjects`). Both use `ReferencePagination` and filter with `int_param`.
  - `set_curriculum(*, actor, year, grade, subjects: list[Subject], ip=None) -> list[int]`
    - runs in `transaction.atomic()`
    - if a removed subject has a `TeachingAssignment` for this year in this grade's sections, raise `RuleError("Remove the teacher assignments for the removed subjects first.")`
    - adds and deletes entries, and returns the sorted subject ids
    - audits `curriculum.updated` with target = the grade and `changes={"academic_year": [year.name, year.name], "subjects": [before_names, after_names]}` (names sorted). No entry if the set didn't change.
  - `CurriculumView(SchoolScopedMixin, RuleErrorMixin, generics.ListAPIView)`: GET lists entries (filters `academic_year`, `grade`); PUT calls `set_curriculum`. Annotate PUT with `extend_schema(request=CurriculumSetSerializer, responses=CurriculumSetSerializer)`.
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
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_sections_subjects_curriculum_api.py -v`. Expected: 404s.
- [ ] **Step 3: Implement** as specified in Interfaces.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass (the schema test included).
- [ ] **Step 5: Commit.** `git commit -m "backend: sections, subjects, curriculum and teacher options API"`

---

### Task 4: Teaching assignments API and academic selectors

**Files:**
- Modify: `backend/apps/academics/{serializers,api,selectors}.py`, `backend/config/urls.py`, `backend/tests/academic_factories.py` (add `assign`)
- Test: `backend/tests/test_teaching_assignments_api.py`, `backend/tests/test_academic_selectors.py`

**Interfaces:**
- Consumes: Tasks 2–3 (`AuditedSchoolViewSet`, `SchoolScopedSerializer`, `eligible_teachers`).
- Produces:
  - `TeachingAssignmentSerializer`
    - scoped querysets: `section` and `subject` to the school; `teacher` to `eligible_teachers(school)`
    - `validate()` sets `attrs["academic_year"] = section.academic_year`, then checks, in this order:
      - the subject is in `CurriculumEntry(academic_year, grade=section.grade)`
      - no other assignment exists for `(section, subject)`, excluding the instance
    - audit fields: `academic_year, section, subject, teacher`
  - `TeachingAssignmentViewSet` (prefix `teaching-assignments`; filters `academic_year`, `section`, `teacher`; `integrity_messages` has `one_teacher_per_section_subject`).
  - Selectors in `apps/academics/selectors.py` (every one filters by school):
    - `current_academic_year(school) -> AcademicYear | None`
    - `teacher_assignments(user, year: AcademicYear | None = None) -> QuerySet[TeachingAssignment]`
      - `school=user.school, teacher=user, academic_year=year or current`
      - `.none()` when there's no year
      - `select_related("section__grade", "subject")`, ordered by section, then subject name
    - `sections_for_teacher(user, year=None) -> QuerySet[Section]`: sections in that year where the user teaches a subject **or** is class teacher; `distinct()`, model ordering.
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
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_teaching_assignments_api.py tests/test_academic_selectors.py -v`. Expected: 404s and ImportError.
- [ ] **Step 3: Implement** as specified in Interfaces.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: teaching assignments API and academic selectors"`

---

### Task 5: Student records and enrolment API

**Files:**
- Create: `backend/apps/students/{__init__,apps,models,admin,serializers,services,api}.py`, `migrations/0001_initial.py` (generated)
- Modify: `backend/config/settings.py` (add `"apps.students"`), `backend/config/urls.py`, `backend/tests/academic_factories.py` (add `make_student`, `enrol`)
- Test: `backend/tests/test_students_api.py`, `backend/tests/test_enrollments_api.py`

**Interfaces:**
- Consumes: Tasks 1–4 (`api_base`, `PersonOptionSerializer`, `current_academic_year`, `Section`).
- Produces, models:
  - `Gender(TextChoices)`: `MALE="male"`, `FEMALE="female"`, `OTHER="other"`.
  - `Student(school, admission_no: Char(30), full_name: Char(150), name_my: Char(150, blank), date_of_birth: Date, gender, is_active=True, user: OneToOne(User, null, SET_NULL, related_name="student_record"), created_at)`
    - ordering `["full_name", "admission_no"]`
    - constraint `student_admission_no_unique` on `(school, admission_no)`
  - `Enrollment(school, academic_year→"enrollments", section→"enrollments", student→"enrollments", roll_no: PositiveSmallInteger null)`
    - all PROTECT; `verbose_name = "enrolment"`, `verbose_name_plural = "enrolments"`
    - constraints:
      - `one_enrollment_per_student_per_year` on `(student, academic_year)`
      - `roll_no_unique_in_section` on `(section, roll_no)` with `condition=Q(roll_no__isnull=False)`
- Produces, serializers:
  - `StudentSerializer`: contract fields.
    - `user` is a nested `PersonOptionSerializer`, read-only.
    - `enrollment` is a `SerializerMethodField` (annotated with `extend_schema_field`) that reads `obj.year_enrollments`.
    - `validate()` checks admission-number uniqueness and that `date_of_birth <= today`.
  - `EnrollmentSerializer`: contract fields.
    - scoped querysets: `section` and `student` to the school
    - `validate()` sets `attrs["academic_year"] = section.academic_year`, then checks:
      - the student is active
      - on PATCH, the section is in the same year
      - one enrolment per student per year
      - the roll number is unique in the section
    - `student` is read-only on update
  - `LinkAccountSerializer`: `user = PrimaryKeyRelatedField`, scoped to `User(school=school, role=STUDENT)`.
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
    - `get_queryset` resolves the year (`int_param("academic_year")` within the school, else `current_academic_year`) and prefetches `Prefetch("enrollments", Enrollment.objects.filter(academic_year=year).select_related("section__grade"), to_attr="year_enrollments")`
    - applies the contract filters
    - actions: `link-account` (POST), `unlink-account` (POST) and `account-options` (GET, `detail=False`, unpaginated `PersonOptionSerializer` of active, unlinked student users)
    - `integrity_messages`: `student_admission_no_unique`
  - `EnrollmentViewSet` (prefix `enrollments`, default pagination; filters `academic_year`, `section`; `integrity_messages` for both of its constraints).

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
    assert row["enrollment"] == {"id": Enrollment.objects.get(section=a).id, "academic_year": year.id, "section": a.id, "section_name": "Grade 5 A", "grade": g5.id, "roll_no": 1}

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
    assert Student.objects.filter(pk=s.pk).exists()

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
    monkeypatch.setattr(EnrollmentSerializer, "validate", lambda self, attrs: {**attrs, "academic_year": attrs["section"].academic_year})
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
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_students_api.py tests/test_enrollments_api.py -v`. Expected: ImportError.
- [ ] **Step 3: Implement** the app, the models, the migration (`makemigrations students`), the services, the serializers and the viewsets.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: student records, account linking and enrolment API"`

---

### Task 6: Student selectors, dashboard count, demo data, team guide

**Files:**
- Create: `backend/apps/students/selectors.py`, `backend/apps/accounts/management/commands/_demo_academics.py`
- Modify:
  - `backend/apps/accounts/api/dashboard.py`: `students` comes from `enrolled_student_count`
  - `backend/apps/accounts/management/commands/seed_demo.py`: call `seed_academics` inside its transaction, and print one summary line
  - `backend/README.md`: the seed section
  - `docs/team-guide.md`: a new section 7a, "Academic data: use the helpers"
- Test: `backend/tests/test_student_selectors.py`, `backend/tests/test_seed_demo.py`, and the Part 2 dashboard test (in `backend/tests/test_audit_dashboard_api.py`; read the merged file for its exact name)

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces, in `apps/students/selectors.py` (every one filters by school, and the year defaults to the current year):
  - `current_enrollment(student, year=None) -> Enrollment | None`
  - `students_in_section(section) -> QuerySet[Student]`: active students enrolled in the section, ordered by `F("enrollments__roll_no").asc(nulls_last=True)`, then `full_name`
  - `student_for_user(user) -> Student | None`: `Student(user=user, school=user.school)`
  - `enrolled_student_count(school, year=None) -> int`: active students with an enrolment in the year; 0 when there's no year
- Produces `seed_academics(demo: School, north: School, teachers: list[User], student_users: list[User]) -> None`, idempotent through `update_or_create` on natural keys:
  - **Demo, years:**
    - `"2025–2026"` (2025-06-01 – 2026-03-31)
    - `"2026–2027"` (2026-06-01 – 2027-03-31), set as the **only** current year (the others are unset first)
  - **Demo, grades:** KG (order 0) and Grade 1 to Grade 5 (orders 1–5). Sections A and B for each, in 2026–2027 only (12 sections).
  - **Demo, class teachers:** section *j* (in model order) gets `teachers[j % 4]`.
  - **Demo, subjects:** Myanmar MYA, English ENG, Mathematics MAT, Science SCI, Social Studies SOC, Art ART, Music MUS, Physical Education PE.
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
    - `date_of_birth = date(2021 - grade.order, i % 12 + 1, 15)`.
  - **North:**
    - `"2026–2027"` as current, Grade 1 with section A, subjects Myanmar and English, and a curriculum with both
    - students `NDS-0001` "Kyaw Kyaw" and `NDS-0002` "Hla Hla", enrolled with roll numbers 1 and 2
    - no teaching assignments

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
```

```python
# Replaces Part 2's dashboard counting test
def test_dashboard_students_are_active_records_enrolled_this_year(admin_client, school, other_school, make_user):
    cur = make_year(school); prev = make_year(school, "2025–2026", date(2025, 6, 1), date(2026, 3, 31), is_current=False)
    grade = make_grade(school); now, before = make_section(cur, grade), make_section(prev, grade)
    for i in range(3): enrol(make_student(school, f"DPS-{i}"), now)
    enrol(make_student(school, "DPS-8", is_active=False), now)     # inactive: not counted
    enrol(make_student(school, "DPS-9"), before)                   # last year only: not counted
    make_student(school, "DPS-7")                                  # not enrolled: not counted
    make_user("s@demo.test", role=Role.STUDENT)                    # a login is not a student record
    enrol(make_student(other_school), make_section(make_year(other_school), make_grade(other_school)))
    for i in range(2): make_user(f"f{i}@demo.test", role=Role.FACULTY)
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

def test_seed_demo_is_idempotent(db, settings):
    settings.DEBUG = True
    call_command("seed_demo"); call_command("seed_demo")
    assert User.objects.count() == 22 and School.objects.count() == 2
    counts = (AcademicYear.objects.count(), Section.objects.count(), Student.objects.count(), Enrollment.objects.count(), TeachingAssignment.objects.count())
    assert counts == (3, 13, 22, 22, 90)

def test_seed_demo_restores_the_demo_current_year(db, settings):
    settings.DEBUG = True; call_command("seed_demo")
    demo = School.objects.get(code="demo")
    AcademicYear.objects.filter(school=demo).update(is_current=False)
    AcademicYear.objects.create(school=demo, name="E2E 1", start_date=date(2090, 6, 1), end_date=date(2091, 3, 31), is_current=True)
    call_command("seed_demo")
    assert current_academic_year(demo).name == "2026–2027"
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_student_selectors.py tests/test_seed_demo.py tests/test_audit_dashboard_api.py -v`. Expected: ImportError, and the dashboard counting test fails (it still counts student accounts).
- [ ] **Step 3: Implement** the selectors, the dashboard change, `seed_academics`, and the extra seed output line: `Academic setup: demo 2 years, 12 sections, 8 subjects, 20 students; north 2 students.`
- [ ] **Step 4: Document the helpers in `docs/team-guide.md` section 7a.**
  - List each helper with its signature, a one-line meaning, and a short example (`for a in teacher_assignments(request.user): ...`).
  - State the rule: "Don't query `academics`/`students` tables yourself for these questions; if you need a new question answered, ask the Admin owner to add a helper."
  - Note that `AuditedSchoolViewSet` in `apps/schools/api_base.py` is available for audited, school-scoped CRUD.
- [ ] **Step 5: Run the full backend suite.** `.venv/Scripts/python -m pytest -v`. Expected: all pass, including the schema test.
- [ ] **Step 6: Commit.** `git commit -m "backend: student selectors, enrolled-student dashboard count, academic demo data, team guide helpers"`

---

# Track B: Frontend (branch `admin/academics-frontend`)

Track B can't call the new endpoints until Task 11: the dev servers serve the main checkout. Verify each task with `npm test && npx tsc --noEmit && npm run lint && npm run build`. Manual checks happen in Task 11.

### Task 7: Types, services, form schemas, helpers and shared strings

**Files:**
- Modify: `frontend/types/api.ts`, `frontend/messages/en.json`, `frontend/messages/my.json`, `docs/i18n.md`
- Create: `frontend/services/academics.ts`, `frontend/services/students.ts`, `frontend/lib/academic-forms.ts`, `frontend/lib/academic-helpers.ts`
- Test: `frontend/lib/academic-forms.test.ts`, `frontend/lib/academic-helpers.test.ts`

**Interfaces:**
- Consumes: the **API contract**; `apiFetch`, `ApiError`, `ensureCsrf`, `getCookie`, `Paginated`; Part 2's services pattern (`services/admin-users.ts`) and the dashboard summary query key.
- Produces, types (exactly the contract shapes):
  - `AcademicYear`, `Grade`, `Section`, `Subject`, `CurriculumEntry`, `CurriculumSet`, `TeachingAssignment`
  - `PersonOption { id: number; full_name: string; email: string }`
  - `Gender = "male" | "female" | "other"`
  - `StudentEnrollmentSummary`, `Student` (`user: PersonOption | null; enrollment: StudentEnrollmentSummary | null`), `Enrollment`
  - `ProtectedErrorBody { detail: string; used_by: Record<string, number> }`
- Produces, `services/academics.ts`:
  - `ACADEMICS_KEY = ["academics"]`
  - `type RecordResource = "academic-years" | "grades" | "sections" | "subjects" | "teaching-assignments" | "students" | "enrollments"`
  - List hooks build their query strings with `listQueryString` (from `lib/academic-helpers.ts`).
  - List hooks:
    - `useAcademicYears()`, `useGrades()`, `useSubjects()`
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
  - `STUDENTS_KEY = ["students"]`, `STUDENTS_PAGE_SIZE = 20`
  - `useStudents(params: { search?: string; academic_year?: number; grade?: number; section?: number; status?: "active" | "inactive"; page?: number })`, with `keepPreviousData`
  - `useStudent(id: number | null)`: detail without `academic_year`, so its `enrollment` is the current year's
  - `useAccountOptions(enabled: boolean)`
  - `useLinkAccount()` (mutation `{ id, user }`), `useUnlinkAccount()` (mutation `id`)
- Produces, `lib/academic-forms.ts`. Error messages are keys under `admin.academics.errors`.
  - `yearSchema`:
    - `name` trimmed, 1–20 (`required` / `tooLong`)
    - `start_date` and `end_date` are `z.iso.date()` (`invalidDate`)
    - refine: end after start, path `end_date`, `endBeforeStart`
  - `gradeSchema`: `name` 1–50; `order` an int 0–999 (`invalidNumber`).
  - `sectionSchema`: `name` 1–20; `grade` a positive int; `class_teacher: number | null`.
  - `subjectSchema`: `name` 1–100; `code` at most 20, default `""`.
  - `studentSchema`:
    - `admission_no` 1–30; `full_name` 1–150; `name_my` at most 150, optional
    - `date_of_birth`: ISO date, not after today (`dobInFuture`)
    - `gender`: an enum of the three values
    - `is_active`: boolean, default true
  - `enrollmentSchema`: `section` a positive int; `roll_no` an int 1–32767 or null/optional (`invalidNumber`).
- Produces, `lib/academic-helpers.ts`:
  - `defaultYearId(years: AcademicYear[]): number | undefined`: the current year, else the latest `start_date`, else undefined.
  - `type SetupStep = "year" | "grade" | "section" | "subject" | "curriculum"`
  - `setupStep(counts: { years: number; grades: number; sections: number; subjects: number; curriculum: number }): SetupStep | null`: the first zero count, in that order.
  - `academicMessageKey(message: string): string | undefined`: exact contract message → key from the messages table.
  - `usedByEntries(err: unknown): { key: string; count: number }[] | null`: from an `ApiError` 400 whose data has `used_by`, ordered `section, curriculumentry, teachingassignment, enrollment`.
  - `allocationRows(curriculum: CurriculumEntry[], assignments: TeachingAssignment[]): { subject: number; subject_name: string; assignment: TeachingAssignment | null }[]`: in curriculum order.
  - `toggleId(ids: number[], id: number): number[]`: adds or removes, and returns the ids sorted ascending.
  - `listQueryString(params: Record<string, string | number | undefined>): string`: drops empty values and `page` 1, trims strings, and keeps insertion order.
- Produces, strings (en + my):
  - `admin.academics.messages.<key>` for every contract message
  - `admin.academics.errors.{required,tooLong,invalidDate,endBeforeStart,invalidNumber,dobInFuture}`
  - `admin.academics.usedBy.{section,curriculumentry,teachingassignment,enrollment}` with `{count}`
  - `admin.academics.deleteBlocked` ("Can't delete this. It is still used by: {list}")
  - `admin.academics.gender.{male,female,other}`
  - an audit label for every new action value, placed where Part 2 keeps audit labels (mirror Part 2's handling of dotted values); if Part 2's audit page has a hard-coded action filter list, add the new values there too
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
expect(subjectSchema.parse({ name: "Art" })).toEqual({ name: "Art", code: "" });
expect(enrollmentSchema.safeParse({ section: 3 }).success).toBe(true);
expect(enrollmentSchema.safeParse({ section: 3, roll_no: 0 }).error?.issues[0].message).toBe("invalidNumber");
expect(gradeSchema.safeParse({ name: "KG", order: 1000 }).success).toBe(false);
```

```ts
// academic-helpers.test.ts
const y = (id: number, start_date: string, is_current = false) => ({ id, name: `Y${id}`, start_date, end_date: "2099-01-01", is_current });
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

const cur = [{ id: 1, academic_year: 9, grade: 5, subject: 40, subject_name: "English" }, { id: 2, academic_year: 9, grade: 5, subject: 50, subject_name: "Mathematics" }];
const maths = { id: 7, academic_year: 9, section: 3, subject: 50, teacher: 11, section_name: "Grade 5 A", subject_name: "Mathematics", teacher_name: "U Min Thu" };
expect(allocationRows(cur, [maths])).toEqual([
  { subject: 40, subject_name: "English", assignment: null },
  { subject: 50, subject_name: "Mathematics", assignment: maths },
]);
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
  - `frontend/app/admin/academics/{YearsTab,YearFormModal,ClassesTab,GradeFormModal,SectionFormModal}.tsx`
  - `frontend/components/academics/{YearSelect,SetupEmptyState,DeleteRecordModal}.tsx`
- Modify: `frontend/messages/en.json`, `frontend/messages/my.json`

**Interfaces:**
- Consumes: Task 7 (hooks, schemas, `defaultYearId`, `setupStep`, `academicMessageKey`, `usedByEntries`); Part 2's `DataTable`, `Modal`, `FormInput`, `ToneBadge`, `EmptyState`, `Loading` and `apiErrorToFieldErrors`; shadcn `Tabs`.
- Produces:
  - `YearSelect({ years: AcademicYear[]; value: number | undefined; onChange: (id: number) => void; label: string })`: a native-styled select with "(current)" after the current year's name.
  - `SetupEmptyState({ step: SetupStep })`: the translated title and description for that step ("Create an academic year first", …). Its action button goes to the right tab: `?tab=years|classes|subjects`.
  - `DeleteRecordModal({ open, onOpenChange, title: string, onConfirm: () => Promise<void> })`:
    - confirms the delete
    - on a protected error, shows `admin.academics.deleteBlocked`, with `{list}` built from `usedByEntries` and `usedBy.<key>` labels
    - shows any other `detail` through `academicMessageKey`
  - The page keeps state in the URL: `?tab=years|classes|subjects|allocation` (default `years`) and `?year=<id>` (default `defaultYearId`). Tabs 2–4 show `YearSelect` above their content.

- [ ] **Step 1: Implement the page shell and both tabs.**
  - **Page:** the title reuses `nav.academics` ("Academics"). The tabs list scrolls horizontally in its own container on phones.
  - **Years tab:** a table with Name, Start, End and Status (`ToneBadge` success "Current" on the current year), plus row actions:
    - Edit (`YearFormModal`)
    - Set as current (hidden on the current year), with a confirm modal: "Students, classes and teachers will use {name} as the current year."
    - Delete (`DeleteRecordModal`)
    - With no years: the "Create an academic year first" `EmptyState` with a create button.
  - **Grades & sections tab:**
    - grades in order, each as a card with Edit and Delete, and its sections for the selected year as chips or rows showing `display_name` and the class teacher name, with Edit and Delete
    - "Add grade" and an "Add section" button per grade
    - `SectionFormModal` fields: name, and class teacher (from `useTeacherOptions`, with a "None" option); the grade and year are fixed from context
    - empty states come from `setupStep` (no year → year step; no grades → grade step)
  - **Errors:** form errors go through `apiErrorToFieldErrors`, with every message translated through `academicMessageKey` when it's known.
- [ ] **Step 2: Add the strings** for both tabs in en + my (natural Burmese, glossary terms).
- [ ] **Step 3: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass, and `/admin/academics` is listed as a static route in the build output.
- [ ] **Step 4: Commit.** `git commit -m "frontend: academic management page with years and grades & sections tabs"`

---

### Task 9: Academics page: Subjects & curriculum, and Teacher allocation

**Files:**
- Create: `frontend/app/admin/academics/{SubjectsTab,SubjectFormModal,CurriculumGrid,AllocationTab}.tsx`
- Modify: `frontend/app/admin/academics/page.tsx`, `frontend/messages/en.json`, `frontend/messages/my.json`

**Interfaces:**
- Consumes: Tasks 7–8 (`useSubjects`, `useCurriculum`, `useSetCurriculum`, `useSections`, `useTeachingAssignments`, `useTeacherOptions`, `useSaveRecord`, `useDeleteRecord`, `allocationRows`, `toggleId`, `SetupEmptyState`, `DeleteRecordModal`).
- Produces: `CurriculumGrid({ yearId: number; grades: Grade[]; subjects: Subject[]; entries: CurriculumEntry[] })`.

- [ ] **Step 1: Implement the Subjects & curriculum tab.**
  - **Subject list:** a table with Name and Code, plus Add, Edit and Delete.
  - **`CurriculumGrid`:** rows are grades, columns are subjects, with one labelled checkbox per cell (`aria-label` "{subject} for {grade}").
    - Each grade tracks its own changed set (`toggleId`).
    - One "Save changes" button sends `PUT curriculum/` for each changed grade, in grade order. It stops at the first error and shows it, translated (e.g. `curriculumHasTeachers`).
    - The grid scrolls in its own container, with a sticky grade column.
  - **Empty states:** no subjects → subject step; no grades → grade step.
- [ ] **Step 2: Implement the Teacher allocation tab.**
  - A section select (sections of the selected year) shows `allocationRows(curriculum for the section's grade, assignments for the section)`.
  - Each row has the subject name and a teacher select (`useTeacherOptions`, plus "Not assigned"). On change:
    - no assignment yet → POST
    - a different teacher → PATCH
    - "Not assigned" → DELETE
  - Show a per-row saving state and an inline translated error.
  - **Empty states:** no sections → section step; the grade has no curriculum → "Choose the subjects for {grade} first", with a link to `?tab=subjects`.
- [ ] **Step 3: Add the strings** in en + my.
- [ ] **Step 4: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "frontend: subjects & curriculum grid and teacher allocation tabs"`

---

### Task 10: Students page, and the sidebar marks both sections built

**Files:**
- Create: `frontend/app/admin/students/page.tsx`, `frontend/app/admin/students/{StudentFormModal,EnrolModal,LinkAccountModal}.tsx`
- Modify:
  - `frontend/lib/admin-nav.ts`: `students` and `academics` get `built: true`
  - `frontend/lib/admin-nav.test.ts`
  - `frontend/e2e/foundation.spec.ts`: 12 → **10** unbuilt sections (the count and the loop bound)
  - `frontend/messages/en.json`, `frontend/messages/my.json`
- Test: `frontend/lib/admin-nav.test.ts`

**Interfaces:**
- Consumes: Tasks 7–8 (`useStudents`, `useStudent`, `useAccountOptions`, `useLinkAccount`, `useUnlinkAccount`, `useSaveRecord("students" | "enrollments")`, `useDeleteRecord`, `useAcademicYears`, `useGrades`, `useSections`, `studentSchema`, `enrollmentSchema`, `YearSelect`, `DeleteRecordModal`); Part 2's `DataTable`, `SearchBar`, `Pagination`, `ToneBadge`, `Modal`, `FormInput`, `EmptyState`.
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
  - **Filters:** `SearchBar` (300 ms debounce); `YearSelect` (default: the current year); grade; section (sections for the chosen year and grade); status (All / Active / Inactive). Changing a filter resets to page 1.
  - **Table:** Admission no.; Name (with `name_my` below it when set); Class (`enrollment.section_name`, or "Not enrolled"); Roll no.; Login (email, or "No login"); Status (`ToneBadge` success "Active" / neutral "Inactive"). `Pagination` sits below it.
  - **Empty states:** a filtered list with no rows → "No students match these filters". No students at all → "Create your first student".
  - **Row click** opens a detail `Modal` (data from `useStudent(id)`) with these actions:
    - **Edit:** `StudentFormModal`; `is_active` is a checkbox there.
    - **Enrol / Change section:** `EnrolModal`, for the **current year** only:
      - the section select lists the current year's sections, plus an optional roll number
      - if `student.enrollment` exists → PATCH that enrolment, otherwise POST
      - if there's no current year → a "Set a current academic year first" message, linking to `/admin/academics`
    - **Link account:** `LinkAccountModal`, a picker from `useAccountOptions`. With no options: "No unlinked student accounts. Create one in Users", linking to `/admin/users`.
    - **Unlink account:** a confirm modal.
    - **Delete:** `DeleteRecordModal`.
  - **Errors:** all server errors are translated through `academicMessageKey`.
- [ ] **Step 4: Add the strings** in en + my.
- [ ] **Step 5: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 6: Commit.** `git commit -m "frontend: student management page with enrolment and account linking"`

---

# Integration

### Task 11: Merge tracks, end-to-end tests, demo data check, PR 3

**Files:**
- Create: `frontend/e2e/academic-setup.spec.ts`
- Modify: `frontend/e2e/user-management.spec.ts` (Part 2): the dashboard students assertion becomes at least **20**

- [ ] **Step 1: Merge both tracks.** Use the target branch from Global Constraints (`dev/admin`, or `admin/academic-setup` while PR 2 is open).

```bash
git checkout dev/admin && git pull
git merge --no-ff admin/academics-backend && git merge --no-ff admin/academics-frontend
```

  The tracks touch separate folders, so there should be no conflicts. If there are any, resolve them by keeping both sides.
- [ ] **Step 2: Migrate and reseed** the dev database (this doesn't touch the running servers).
  - Run `cd backend && .venv/Scripts/python manage.py migrate && .venv/Scripts/python manage.py seed_demo`.
  - Expected: two migrations applied, and the seed prints `Academic setup: demo 2 years, 12 sections, 8 subjects, 20 students; north 2 students.`
- [ ] **Step 3: Manual check** as `admin@demo.zeeqwat.test`:
  - the dashboard shows 20 students
  - `/admin/academics`: every tab shows the seeded data
  - `/admin/students`: 20 rows across 1 page of 20, and the grade filter works
  - switching to Burmese leaves no English text on either page
- [ ] **Step 4: Write `academic-setup.spec.ts`.**
  - **Conventions:**
    - Sign in the way `foundation.spec.ts` does, with the right password the first time.
    - Make every name unique per run with `const RUN = Date.now().toString().slice(-6)`.
    - Send API calls through `page.request` with the `X-CSRFToken` header taken from the `csrftoken` cookie.
  - **`admin runs the academic setup flow`**, as the demo admin, wrapped in `try/finally`:
    1. Years tab: create year `E2E ${RUN}` (2090-06-01 – 2091-03-31) and set it as current; the "Current" badge moves to it.
    2. Grades & sections: add grade `E2E Grade ${RUN}` (order 99), then section "A", with class teacher Daw Hnin Wai.
    3. Subjects & curriculum: add subject `E2E Subject ${RUN}`, tick it for the new grade, and save.
    4. Teacher allocation: pick section `E2E Grade ${RUN} A` and assign U Min Thu to the subject.
    5. Through the API: create a student-role user `e2e-student-${RUN}@demo.zeeqwat.test`.
    6. Students: create student `E2E-${RUN}` / `E2E Student ${RUN}`, enrol them in the new section with roll number 1, and link the new account. The row shows the class and the email.
    - **`finally`:**
      - set "2026–2027" as current again through the API
      - delete, through the API and in this order: the enrolment, the teaching assignment, the curriculum (PUT `subjects: []`), the section, the grade, the subject, the student and the year
      - deactivate the e2e user
  - **`north admin sees none of the demo school's students`:** as `admin@north.zeeqwat.test`, `/admin/students` lists exactly the 2 north students, and searching "Aung Myat" finds no rows.
  - **`academic pages work on a phone`** (`test.use({ viewport: { width: 390, height: 844 } })`):
    - `/admin/academics` and `/admin/students` have no page-level horizontal scroll (the same `fitsWidth` check as in the foundation spec)
    - the tabs and the "Create student" button are reachable, and the button is 40 px tall
- [ ] **Step 5: Run the e2e suite.** With the user's servers running: `cd frontend && npm run e2e`.
  - Expected: all specs pass (foundation with 10 unbuilt sections, user management, academic setup).
  - Afterwards, `GET /api/admin/academic-years/` still shows "2026–2027" as current, with no `E2E` rows.
- [ ] **Step 6: Run the full check.** Backend `.venv/Scripts/python -m pytest`; frontend `npm test && npx tsc --noEmit && npm run lint && npm run build && npm run e2e`. Expected: all green, with no warnings.
- [ ] **Step 7: Commit and push.**

```bash
git add frontend/e2e && git commit -m "test: academic setup end-to-end tests"
git push
gh pr create --base main --head dev/admin --title "Admin: academic setup, student records, enrolment and read helpers" --body "<summary, screenshots (desktop + 390 px), test results, the team-guide helper section; ends with the Claude Code line>"
```

  Open the PR only once PR 2 is merged. Don't merge it; the Git lead decides after review.
