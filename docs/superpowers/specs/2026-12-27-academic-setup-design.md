# Admin slice 3: Academic setup (years, terms, classes, subjects, teacher allocation, student records)

**Owner:** Htet Myet (Admin module) · **Status:** approved 2026-12-27, revised 2026-12-27 (scope approved by the owner; pre-flight review fixes applied) · **Starts after:** Part 2 (User Management) is merged (done: PR #6, merge commit `5397fb1`), because it reuses Part 2's shared UI components and user accounts.

## Revision 2026-12-27: gaps from Faculty and Finance

Chan (Faculty: attendance, homework, marks) and Sai (Finance: fees per grade and year, admission fees, pro-rating on withdrawal) will build on these tables. They found gaps. The owner decided what joins this slice:

| Added | Why |
|---|---|
| Optional Burmese names (`name_my`) on years, terms, grades, sections and subjects, plus Burmese labels in the API | Burmese screens, fee structures and report cards need Burmese class and subject names |
| `Term` inside an academic year, with `current_term` and `terms_for_year` helpers | Faculty groups marks and exams by term; Finance may bill per term |
| `Enrollment.start_date` and `end_date` (leaving date) | Finance pro-rates on joining and leaving; Faculty needs "the class list on a date" |
| `Student.admission_date` (optional) | Kept on the record; admission paperwork asks for it |
| `Section.room` (optional) | Faculty shows where a class meets |
| Helpers `students_in_grade`, `admission_year`, `assignment_for`, `teacher_can_see_student`, `students_for_teacher`; `students_in_section` gains `on_date` | Finance bills per grade and charges admission fees once; Faculty checks access without re-querying the tables |
| Demo data for all of the above | So teammates can test against real-looking data |

Everything else they raised is deferred. The table is under Non-goals.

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
- **Terms**: optional parts of a year, e.g. "Term 1", with start and end dates inside the year. A year may have none.
- **Grades**: school-wide levels, e.g. KG, Grade 1 … Grade 12, with a display order.
- **Sections**: classes inside a grade for a given year, e.g. Grade 5 A, with an optional class teacher and an optional room.
- **Burmese names**: years, terms, grades, sections and subjects each have an optional name in Burmese.
- **Subjects and curriculum**
  - A school-wide subject list, e.g. Myanmar, English, Mathematics, Science.
  - For each year, the set of subjects each grade studies.
- **Teacher allocation**: for each year, which teacher teaches which subject to which section.
- **Student records**
  - A student is a **school record**: admission number, full name, optional name in Burmese script, date of birth, gender, optional admission date.
  - The record is **separate from login accounts**. The admin can optionally link an existing student-role account to it.
- **Enrolment**: put a student into one section for a year, with an optional roll number, a start date and an optional leaving date.
- **Read helpers for teammates**: small, documented Python functions other modules call instead of re-querying these tables (full list below).
- **Dashboard count**: "Total students" counts active student records enrolled in the current year who haven't left, instead of student user accounts.
- **Demo data**: `seed_demo` builds a realistic academic setup for the demo schools.

## Non-goals (later slices)

- Admissions workflow (component 1.2).
- Promotion to the next year, transfers and withdrawal workflows. Slice 3 has an "active" flag on a student and a leaving date on an enrolment, nothing more.
- Attendance, exams, fees.
- Faculty, Students and Parents portal pages: those teams build them using the helpers.
- Excel import/export.
- Faculty profile records (component 1.4). Teacher allocation points directly at faculty user accounts for now.

**Gaps raised by Faculty and Finance, deferred by the owner:**

| Gap | Goes to |
|---|---|
| Branches / campuses | School Settings (later Admin slice) |
| School policy (attendance mode, approval switches) | School Settings |
| Guardians, the fee payer, sibling links, guardian contact permission | Guardians & parent linking |
| Staff records (non-teaching staff, staff code, position) and staff attendance | Faculty Management (component 1.4) |
| Timetable periods and substitutions | Timetable |
| Teaching-assignment history (revoked or ended assignments) | Later. The audit log keeps the history for now |
| Who owns exam setup | Undecided by the owner. Don't build it in either module yet |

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
| `AcademicYear` | school, name, name_my (optional), start_date, end_date, is_current | name unique per school; start < end; **at most one current per school** (partial unique constraint); setting a year current unsets the others in one transaction; its dates can't change so that a term or enrolment falls outside them |
| `Term` | school, academic_year, name, name_my (optional), start_date, end_date | name unique per year; start < end; dates inside the year; terms of one year don't overlap (end dates count as inside the term); sorted by start date; the year is fixed after create; a year may have zero terms |
| `Grade` | school, name, name_my (optional), order | name unique per school; sorted by `order` |
| `Section` | school, academic_year, grade, name, name_my (optional), room (optional), class_teacher (User, faculty, nullable) | unique (academic_year, grade, name); year, grade and teacher all from the same school; teacher must be an active faculty user (an edit may keep the current teacher unchanged even if that teacher was deactivated since); year and grade are fixed after create, so enrolments and assignments always match their section |
| `Subject` | school, name, name_my (optional), code (optional) | name unique per school; code unique per school when set |
| `CurriculumEntry` | school, academic_year, grade, subject | unique (academic_year, grade, subject) |
| `TeachingAssignment` | school, academic_year, section, subject, teacher | unique (section, subject): one teacher per subject per section; the subject must be in that grade's curriculum for that year; the teacher must be an active faculty user of the same school (an edit may keep the current teacher unchanged); the API says whether the teacher is still active, so the screen can warn |
| `Student` | school, admission_no, full_name, name_my (optional), date_of_birth, gender (`male` / `female` / `other`), admission_date (optional), is_active, user (OneToOne to a student-role User, nullable) | admission_no unique per school; a linked user must have role `student`, the same school, and not already be linked |
| `Enrollment` | school, academic_year, section, student, roll_no (optional), start_date, end_date (optional) | unique (student, academic_year); unique (section, roll_no) when roll_no is set; section must belong to that academic year; start_date and end_date inside the year; end_date ≥ start_date; only an active student can be enrolled (checked on create only, so a deactivated student's enrolment can still be marked as left) |

Foreign keys use `PROTECT` where history depends on them, so a used year, grade, section, subject or student can't be deleted. A year with terms can't be deleted either. The API returns `400 {"detail": "<reason>"}` saying what still uses it. Unused records can be deleted. Nothing points at a term yet, so a term can always be deleted; later modules that reference terms must use `PROTECT`.

Apps: `backend/apps/academics/` (years, terms, grades, sections, subjects, curriculum, teaching assignments, helpers) and `backend/apps/students/` (students, enrolment, helpers). Every create, update and delete is recorded with `record_audit`.

### Burmese names: one display rule

- `name_my` is optional everywhere. It may be blank, and it isn't unique; the English `name` stays the key.
- **The UI shows `name_my` when the language is Burmese and `name_my` isn't blank; otherwise it shows `name`.** Every module uses this rule. The one exception: a management table or form for the record itself (e.g. the subject list) may show both names side by side.
- A section's full label:
  - English: `section.display_name`, e.g. "Grade 5 A" (the name promised in the Faculty guide).
  - Burmese: `section.display_name_my`. It joins the grade's Burmese name and the section's Burmese name, and uses the English name for any part without one, e.g. "ပဉ္စမတန်း A". It is never blank.
- API rows that carry a subject or section label (curriculum, teaching assignments, enrolments) also carry its Burmese label (`subject_name_my`, `section_name_my`), built the same way, never blank.

### Enrolment dates

- `start_date` is the first day in the class. `end_date` is the **last day at school** (the leaving date), or empty while the student stays. Both must be inside the year, and `end_date` can't be before `start_date`. A leaving date in the future is allowed.
- **Default start date:** today, if today is inside the year; otherwise the year's start date. So a student enrolled mid-year gets the real joining date, and a class set up before the year starts (or back-filled for a past year) covers the whole year. The enrolment form shows the default, and the admin can change it.
- A student is **on roll on a date** when `start_date ≤ date ≤ coalesce(end_date, academic_year.end_date)`: an empty `end_date` means the end of the enrolment's year, so a date after the year ends puts nobody on roll.
- Setting a leaving date doesn't deactivate the student record, and the record and the enrolment are kept. Deactivating is a separate admin action.
- **Limitation:** there is still one enrolment per student per year. Moving a student to another section mid-year edits the same enrolment, so the enrolment shows only the latest section. The audit log keeps the history of section changes. A full transfer and withdrawal workflow is a non-goal.

## API (under `/api/admin/`, school admins only: 401 signed out, 403 other roles)

| Endpoint | Purpose |
|---|---|
| `academic-years/` (list, create, retrieve, update, delete) + `POST academic-years/{id}/set-current/` | Years |
| `terms/?academic_year=` (CRUD) | Terms of a year |
| `grades/` (CRUD) | Grades |
| `sections/?academic_year=&grade=` (CRUD) | Sections |
| `subjects/` (CRUD) | Subjects |
| `curriculum/?academic_year=&grade=` (list) + `PUT curriculum/` with `{academic_year, grade, subjects: [ids]}` | Set the subjects a grade studies in a year |
| `teaching-assignments/?academic_year=&section=&teacher=` (CRUD) | Teacher allocation |
| `students/?search=&grade=&section=&academic_year=&status=&page=` (CRUD) + `POST students/{id}/link-account/` with `{user}` + `POST students/{id}/unlink-account/` | Student records |
| `enrollments/?academic_year=&section=` (list, create, update, delete) | Enrolment, including the start date and the leaving date |

Lists are paginated and sorted sensibly: terms by start date, grades by order, sections by grade then name, students by name. Another school's ids return 404. Errors use the existing shapes. The plan's API contract has every field, default and message.

## Read helpers for other modules (the shared contract)

- `apps/academics/selectors.py`:
  - `current_academic_year(school) -> AcademicYear | None`
  - `current_term(school, on_date=None) -> Term | None`: the current year's term that contains `on_date` (default today); None between terms, outside the year, or with no current year
  - `terms_for_year(school, year=None) -> QuerySet[Term]`: sorted by start date
  - `teacher_assignments(user, year=None) -> QuerySet[TeachingAssignment]`
  - `sections_for_teacher(user, year=None) -> QuerySet[Section]`: sections where the user teaches a subject **or** is the class teacher
  - `assignment_for(user, section, subject) -> TeachingAssignment | None`: the user teaches this subject in this section (the section fixes the year)
- `apps/students/selectors.py`:
  - `current_enrollment(student, year=None) -> Enrollment | None`
  - `students_in_section(section, on_date=None) -> QuerySet[Student]`
    - without `on_date`: the current class list. Active students enrolled in the section who haven't left (no leaving date, or a leaving date today or later). The start date is ignored, so a class set up before the year starts is listed in full.
    - with `on_date`: the students on roll on that date. `is_active` is ignored here, so past class lists stay complete after a student is deactivated.
  - `students_in_grade(grade, year=None, on_date=None) -> QuerySet[Student]`: the same rule across every section of the grade in the year
  - `admission_year(student) -> AcademicYear | None`: the year of the student's earliest enrolment (by year start date)
  - `teacher_can_see_student(user, student, year=None) -> bool`: the student has an enrolment in the year in one of `sections_for_teacher(user, year)`, including students who have left
  - `students_for_teacher(user, year=None) -> QuerySet[Student]`: every student `teacher_can_see_student` allows
  - `student_for_user(user) -> Student | None`
  - `enrolled_student_count(school, year=None) -> int`

All helpers filter by school and default to the current year. They're documented in `docs/team-guide.md`, so teammates know to use them. **One teacher rule everywhere:** a teacher's sections are those where they teach a subject or are the class teacher. Only `assignment_for` is subject-specific: a class teacher has no subject rights unless they're also assigned the subject.

## Screens (Admin portal; bilingual; work at 390 px)

- **`/admin/academics`** (the sidebar's "Academic Management" item becomes built) has tabs:
  1. **Years**: list, create and edit (with the Burmese name); "Set as current" with a badge on the current year; a "Terms" action opens a small dialog to list, add, edit and delete that year's terms.
  2. **Grades & sections**: grades in order; per grade, the sections for the selected year, with an optional class teacher and room. Grade and section forms have "Name in Burmese (optional)".
  3. **Subjects & curriculum**: the subject list (with Burmese names), plus a grade × subject checklist for the selected year.
  4. **Teacher allocation**: per section, each curriculum subject with a teacher picker; the picker lists only active faculty of this school. An assignment or class teacher whose account was deactivated shows a "Teacher inactive" warning, so the admin can reassign.
- **`/admin/students`** (the "Student Management" item becomes built):
  - a searchable, filterable student table (grade, section, year, status); a student who left shows a "Left" badge
  - create and edit student, including the admission date
  - enrol in, or change, a section for the current year, with a start date
  - "Mark as left" sets the leaving date; it can be cleared
  - link or unlink a login account; the picker lists only unlinked student-role accounts of this school
- Names follow the display rule above in every list, select and label.
- A year selector defaults to the current year. Empty states guide the order of setup: "Create an academic year first", then grades, then sections, and so on.
- The screens reuse the shared components from Part 2 (DataTable, Modal, FormInput, StatusBadge, SearchBar, Pagination, EmptyState, Loading).

## Demo data (`seed_demo`)

For Demo Private School:
- current year 2026–2027 (1 June 2026 – 31 March 2027) plus the previous year
- three terms in 2026–2027: Term 1 (1 June – 30 September 2026), Term 2 (1 October – 31 December 2026), Term 3 (1 January – 31 March 2027), with Burmese names
- grades KG and Grade 1–5, with Burmese names, each with sections A and B in the current year, each section with a room
- 8 subjects with Burmese names, with a curriculum per grade
- teacher1–4 assigned across sections
- 20 student records: 12 linked to the existing `student1–12` accounts and 8 without logins, enrolled across the sections. All start on 1 June 2026 except one mid-year joiner (2 November 2026). Ten have an admission date.

The Burmese names are marked for native review. North Demo School gets a smaller set, to show isolation. The E2E Test School gets one current year only. The command stays idempotent.

## Testing

- Backend: tests written first for every model rule:
  - the one-current-year constraint
  - term rules: dates inside the year, no overlap (also when two requests race), name unique per year, a year's dates can't shrink past its terms or enrolments
  - enrolment dates: the default, inside the year, end ≥ start
  - same-school validation everywhere
  - curriculum required for teacher assignments
  - one enrolment per year
  - PROTECT deletes returning 400
  - the account link rules
  - every endpoint's school isolation (404) and role checks (401/403)
  - audit entries, including term create, update and delete
  - every helper, including the date cases and school isolation
- Frontend: Vitest for form schemas and pure helpers (including the display rule and the default start date), and e2e for the setup flow: create a year, set it current, add a term, add a grade and section, a subject and curriculum, assign a teacher, create a student and enrol them with a start date, link an account, mark them as left. Plus a 390 px check.

## Open for the team

- Confirm the school year months (June → March assumed) and grade names (KG + Grade 1–12 assumed).
- Burmese labels for the new terms (academic year, term, section, room, curriculum, admission number, admission date, roll number, leaving date) go on the `docs/i18n.md` "please check" list.
- The Burmese grade, subject and term names in the demo data need a native speaker's check.
