# Admin slice 3: Academic setup (years, classes, subjects, teacher allocation, student records)

**Owner:** Htet Myet (Admin module) · **Status:** approved 2026-12-27 · **Starts after:** Part 2 (User Management) is merged, because it reuses Part 2's shared UI components and user accounts.

## Why

Every other module needs this data before it can stop using fake data:
- **Faculty** shows a teacher only their assigned classes and subjects.
- **Students** and **Parents** need a student's current class.
- **Finance** bills per student or class for an academic year.

The Admin docs say "Admin owns staff and class allocation" and "Admin owns enrollment". This slice builds Admin component **1.5 Academic Management**, plus the **student record** core from component 1.3, so teammates get real, school-isolated academic data and simple helpers to read it.

## Goals

- **Academic years**
  - The admin creates years, e.g. "2026–2027", with start and end dates.
  - Exactly one year per school is marked **current**.
- **Grades**: school-wide levels, e.g. KG, Grade 1 … Grade 12, with a display order.
- **Sections**: classes inside a grade for a given year, e.g. Grade 5 A, with an optional class teacher.
- **Subjects and curriculum**
  - A school-wide subject list, e.g. Myanmar, English, Mathematics, Science.
  - For each year, the set of subjects each grade studies.
- **Teacher allocation**: for each year, which teacher teaches which subject to which section.
- **Student records**
  - A student is a **school record**: admission number, full name, optional name in Burmese script, date of birth, gender.
  - The record is **separate from login accounts**. The admin can optionally link an existing student-role account to it.
- **Enrolment**: put a student into one section for a year, with an optional roll number.
- **Read helpers for teammates**: small, documented Python functions other modules call instead of re-querying these tables:
  - the current year
  - a teacher's assignments
  - a student's current enrolment
  - a section's students
- **Dashboard count**: "Total students" counts active student records enrolled in the current year, instead of student user accounts.
- **Demo data**: `seed_demo` builds a realistic academic setup for the demo schools.

## Non-goals (later slices)

- Admissions workflow (component 1.2).
- Guardians and parent linking.
- Promotion to the next year, transfers and withdrawal workflows. Slice 3 only has an "active" flag on a student.
- Timetable, attendance, exams, fees.
- Faculty, Students and Parents portal pages: those teams build them using the helpers.
- Excel import/export.
- Faculty profile records (component 1.4). Teacher allocation points directly at faculty user accounts for now.

## Anti-goals (a failure even if it "works")

- Any academic record visible or writable across schools, including a teacher or student from another school being assigned or enrolled.
- A student enrolled twice in the same year.
- Losing history: deleting a year, grade, section, subject or student that other records depend on.
- Teammates copying the tables' logic into their modules instead of using the helpers.
- English-only screens, or screens that break on phones.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. Students are login accounts** (enrol `User` rows with the student role) | Fast; reuses Part 2. But every child needs an email and an account, and there's nowhere to keep an admission number, date of birth or name. Young students without email can't be enrolled. | Rejected |
| **B. Students are school records, with an optional linked login** | One more table and a simple student list. Future admissions, guardians and promotion attach to the record. Login is added only when a student needs portal access. | **Chosen by the user** |
| C. Full Student + Faculty profile modules now | The most complete, but it doubles the slice and delays the data teammates are waiting for. | Rejected for now; faculty profiles come later |

## Data model (builder's calls, stated for review)

Every model has a `school` foreign key, as the spec requires. Views use `SchoolScopedMixin`, which forces the user's school on create and update. Serializers keep `school` read-only and scope every related-field queryset to the user's school.

| Model | Fields | Rules |
|---|---|---|
| `AcademicYear` | school, name, start_date, end_date, is_current | name unique per school; start < end; **at most one current per school** (partial unique constraint); setting a year current unsets the others in one transaction |
| `Grade` | school, name, order | name unique per school; sorted by `order` |
| `Section` | school, academic_year, grade, name, class_teacher (User, faculty, nullable) | unique (academic_year, grade, name); year, grade and teacher all from the same school; teacher must be an active faculty user |
| `Subject` | school, name, code (optional) | name unique per school; code unique per school when set |
| `CurriculumEntry` | school, academic_year, grade, subject | unique (academic_year, grade, subject) |
| `TeachingAssignment` | school, academic_year, section, subject, teacher | unique (section, subject): one teacher per subject per section; the subject must be in that grade's curriculum for that year; the teacher must be an active faculty user of the same school |
| `Student` | school, admission_no, full_name, name_my (optional), date_of_birth, gender (`male` / `female` / `other`), is_active, user (OneToOne to a student-role User, nullable) | admission_no unique per school; a linked user must have role `student`, the same school, and not already be linked |
| `Enrollment` | school, academic_year, section, student, roll_no (optional) | unique (student, academic_year); unique (section, roll_no) when roll_no is set; section must belong to that academic year |

Foreign keys use `PROTECT` where history depends on them, so a used year, grade, section, subject or student can't be deleted. The API returns `400 {"detail": "<reason>"}` saying what still uses it. Unused records can be deleted.

Apps: `backend/apps/academics/` (years, grades, sections, subjects, curriculum, teaching assignments, helpers) and `backend/apps/students/` (students, enrolment, helpers). Every create, update and delete is recorded with `record_audit`.

## API (under `/api/admin/`, school admins only: 401 signed out, 403 other roles)

| Endpoint | Purpose |
|---|---|
| `academic-years/` (list, create, retrieve, update, delete) + `POST academic-years/{id}/set-current/` | Years |
| `grades/` (CRUD) | Grades |
| `sections/?academic_year=&grade=` (CRUD) | Sections |
| `subjects/` (CRUD) | Subjects |
| `curriculum/?academic_year=&grade=` (list) + `PUT curriculum/` with `{academic_year, grade, subjects: [ids]}` | Set the subjects a grade studies in a year |
| `teaching-assignments/?academic_year=&section=&teacher=` (CRUD) | Teacher allocation |
| `students/?search=&grade=&section=&academic_year=&status=&page=` (CRUD) + `POST students/{id}/link-account/` with `{user}` + `POST students/{id}/unlink-account/` | Student records |
| `enrollments/?academic_year=&section=` (list, create, update, delete) | Enrolment |

Lists are paginated and sorted sensibly: grades by order, sections by grade then name, students by name. Another school's ids return 404. Errors use the existing shapes.

## Read helpers for other modules (the shared contract)

- `apps/academics/selectors.py`:
  - `current_academic_year(school) -> AcademicYear | None`
  - `teacher_assignments(user, year=None) -> QuerySet[TeachingAssignment]`
  - `sections_for_teacher(user, year=None)`
- `apps/students/selectors.py`:
  - `current_enrollment(student, year=None) -> Enrollment | None`
  - `students_in_section(section) -> QuerySet[Student]`
  - `student_for_user(user) -> Student | None`

All helpers filter by school and default to the current year. They're documented in `docs/team-guide.md`, so teammates know to use them.

## Screens (Admin portal; bilingual; work at 390 px)

- **`/admin/academics`** (the sidebar's "Academic Management" item becomes built) has tabs:
  1. **Years**: list, create and edit; "Set as current" with a badge on the current year.
  2. **Grades & sections**: grades in order; per grade, the sections for the selected year, with an optional class teacher.
  3. **Subjects & curriculum**: the subject list, plus a grade × subject checklist for the selected year.
  4. **Teacher allocation**: per section, each curriculum subject with a teacher picker; the picker lists only active faculty of this school.
- **`/admin/students`** (the "Student Management" item becomes built):
  - a searchable, filterable student table (grade, section, year, status)
  - create and edit student
  - enrol in, or change, a section for the current year
  - link or unlink a login account; the picker lists only unlinked student-role accounts of this school
- A year selector defaults to the current year. Empty states guide the order of setup: "Create an academic year first", then grades, then sections, and so on.
- The screens reuse the shared components from Part 2 (DataTable, Modal, FormInput, StatusBadge, SearchBar, Pagination, EmptyState, Loading).

## Demo data (`seed_demo`)

For Demo Private School:
- current year 2026–2027 (1 June 2026 – 31 March 2027) plus the previous year
- grades KG and Grade 1–5, each with sections A and B in the current year
- 8 subjects, with a curriculum per grade
- teacher1–4 assigned across sections
- 20 student records: 12 linked to the existing `student1–12` accounts and 8 without logins, enrolled across the sections

North Demo School gets a smaller set, to show isolation. The command stays idempotent.

## Testing

- Backend: tests written first for every model rule:
  - the one-current-year constraint
  - same-school validation everywhere
  - curriculum required for teacher assignments
  - one enrolment per year
  - PROTECT deletes returning 400
  - the account link rules
  - every endpoint's school isolation (404) and role checks (401/403)
  - audit entries
  - the helpers
- Frontend: Vitest for form schemas and pure helpers, and e2e for the setup flow: create a year, set it current, add a grade and section, a subject and curriculum, assign a teacher, create a student and enrol them, link an account. Plus a 390 px check.

## Open for the team

- Confirm the school year months (June → March assumed) and grade names (KG + Grade 1–12 assumed).
- Burmese labels for the new terms (academic year, section, curriculum, admission number, roll number) go on the `docs/i18n.md` "please check" list.
