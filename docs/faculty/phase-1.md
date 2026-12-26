# Faculty module, phase 1

Status on 27 December 2026: all 13 Faculty components work locally with fictional data, in English and Burmese. Nothing is deployed. Admin-owned data (staff, classes, timetable, students) comes from a temporary stand-in until the Admin module provides it.

## Run it (Windows PowerShell)

You need Node 20.9+, Python 3.13+ and PostgreSQL 15+ installed. Run everything from the repo root.

**First time only**

```powershell
powershell -ExecutionPolicy Bypass -File backend\scripts\dev-db.ps1
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
cd frontend; npm ci; cd ..
```

`dev-db.ps1` creates a private database on port 5433 and a git-ignored `.env`. It does not touch a PostgreSQL service you already run. Docker works too: see the root README.

**Every time**

```powershell
# Window 1: database, then Django
powershell -ExecutionPolicy Bypass -File backend\scripts\dev-db.ps1
cd backend
.venv\Scripts\python.exe manage.py migrate
.venv\Scripts\python.exe manage.py seed_demo
.venv\Scripts\python.exe manage.py seed_faculty_demo
.venv\Scripts\python.exe manage.py runserver 8000

# Window 2: Next.js
cd frontend
npm run dev
```

Open http://localhost:3000 and sign in. `seed_faculty_demo --reset` deletes the Faculty demo data and creates it again around today's date. Use it when the demo dates have become old.

| Account (password `Demo-pass-2026`) | Shows |
|---|---|
| `teacher1@demo.zeeqwat.test` | Main demo teacher: Grade 5 (A), 5 (B), 6 (A), attendance once a day |
| `teacher2@demo.zeeqwat.test` | Second teacher with other classes |
| `teacher3@demo.zeeqwat.test` | Left the school: access is refused |
| `teacher4@demo.zeeqwat.test` | Has an account but no staff record |
| `teacher1@north.zeeqwat.test` | Other school: attendance every period, Monday to Friday |

The main demo school has classes every day, Sunday included, so that the demo always has something to show.

### Play Admin's part

Teachers can never approve anything. In development, a command stands in for Admin. It only runs with `DEBUG=True` and has no URL.

```powershell
cd backend
.venv\Scripts\python.exe manage.py dev_admin list
.venv\Scripts\python.exe manage.py dev_admin approve <id> --note "Checked"
.venv\Scripts\python.exe manage.py dev_admin reject <id> --note "Please explain"
.venv\Scripts\python.exe manage.py dev_admin approve <leave id> --substitute teacher2@demo.zeeqwat.test
.venv\Scripts\python.exe manage.py dev_admin --help
```

## The 13 components

"Demo integration" means that the screen and its rules are real, but some of the data belongs to Admin and comes from `apps/integration` for now.

| # | Component | Page | Implemented | Demo integration | Deferred | Checked by |
|---|---|---|---|---|---|---|
| 3.1 | Account and profile | `/faculty/profile` | Staff record, contact correction request | Staff record | Photo; e-mail change (Admin) | pytest, browser |
| 3.2 | Classes and subjects | `/faculty/classes` | Classes, subjects, rosters, past terms, change request | Allocations, rosters, terms | None | pytest, browser (page opens) |
| 3.3 | Timetable | `/faculty/timetable` | Day and week, substitutions, change request | Timetable, substitutions | Printing | pytest, browser |
| 3.4 | Student attendance | `/faculty/attendance` | Day or period register, lock, correction, totals | Roster, attendance policy | Offline saving | pytest, browser |
| 3.5 | Homework | `/faculty/assignments` | Draft, publish, check, return, files | Student hand-ins (`dev_admin hand-in`) | Student side (Students module) | pytest, browser |
| 3.6 | Teaching files | `/faculty/resources` | Notes, worksheets, approved links, archive | Approved link list | Large video files | pytest, browser |
| 3.7 | Exams | `/faculty/exams` | Schedule, duties, question paper, issue report | Exams, papers, duties | None | pytest, browser |
| 3.8 | Marks and results | `/faculty/marks` | Draft, checks, submit, lock, correction | Review and publishing | None | pytest, browser |
| 3.9 | Student records | `/faculty/progress` | Attendance, marks, homework, remarks, support request | Student records | Charts | pytest, browser |
| 3.10 | Announcements and events | `/faculty/announcements` | School and class news, own drafts, events, notification history, bell in the top bar | Events, approval | None | pytest, browser |
| 3.11 | Staff attendance and leave | `/faculty/leave` | Own attendance, balance, leave request with file | Attendance records, balances | Check-in device | pytest, browser |
| 3.12 | Communication and support | `/faculty/messages` | Guardian, student and Admin messages, safeguarding | Guardians, message review, delivery | Real SMS or e-mail (never sent) | pytest, browser |
| 3.13 | Settings and privacy | `/faculty/settings` | Language, notification choices, password, sign-ins | None | Two-step sign-in | pytest, browser |

## Made for teachers who are new to systems like this

- **Home** shows the next class, six large task buttons with what is waiting, today's classes and the two latest announcements.
- **Search** (top bar) finds students, classes, homework and tasks. Before typing, it lists everything a teacher can do. It accepts English, Burmese, Burmese digits and short forms such as `5a`. It runs in the browser on lists the teacher may already see, so it needs no new API and cannot show other classes. The words behind each task are in `frontend/lib/faculty/search.ts`: add the words your teachers really use.
- **The menu** has four groups: Every day, My students, School, Me. Page titles are the same as the menu labels.
- **Dates** are shown in words. Browsers write them as day/month or month/day, which is easy to misread.
- Teachers read "school office" (ကျောင်းရုံးခန်း) where the team says Admin.
- Things that are rarely needed are folded: past exams, finished marks, own attendance history, sign-ins, privacy.

## Rules the server enforces

- The teacher and school come from the session. IDs in a request are never trusted as permission.
- Another school's record, or a class, student, paper or lesson that is not the teacher's, answers 404.
- One register per class and day (or per period). The whole roster is saved, or nothing.
- Submitted attendance and marks are locked. A correction keeps the original until Admin approves.
- Highest mark, pass mark, decimals and grades come from the exam paper. Blank is incomplete, 0 is a mark, absent is separate.
- Saving marks sends the version that was opened, so two people cannot overwrite each other.
- Files are private, at most 5 MB, and checked by content: PDF, PNG, JPG, DOCX, PPTX.
- Safeguarding concerns go only to the Admin inbox. Notifications and audit records never contain their text.
- Important actions are written to the shared audit log.

## API

All paths start with `/api/teacher/`, end with `/`, and use the shared session cookie and CSRF token. This prefix leaves `/api/faculty/` free for Admin's staff management. Errors look like `{"code": "marks_invalid", "params": {"max": 50}, "fields": {"<student id>": "above_maximum"}}`. The frontend translates the codes (`faculty.errors` in the messages files). Dates and times are school-local text (`2026-12-27`, `09:00`).

| Path | Methods | Purpose |
|---|---|---|
| `context/`, `dashboard/`, `profile/` | GET | Teacher, today's overview, staff record |
| `classes/?term_id=` | GET | Allocations and rosters |
| `timetable/?start=&end=` | GET | Lessons, at most 32 days |
| `requests/?kind=` | GET, POST | Everything a teacher asks Admin for |
| `attendance/options/?date=`, `attendance/summary/?class_id=` | GET | Registers for a day; totals |
| `attendance/register/` | GET, POST | Read or submit one register |
| `attendance/registers/<id>/corrections/` | POST | `{reason, changes}` |
| `assignments/`, `assignments/<id>/` | GET, POST, PUT | Drafts can be edited |
| `assignments/<id>/publish/` | POST | Lock and publish |
| `submissions/<id>/grade/` | PUT | `{points, feedback, return}` |
| `resources/`, `resources/<id>/` | GET, POST, PUT, DELETE | DELETE archives |
| `exams/`, `exams/papers/<id>/question-paper/` | GET, POST | Schedule; send a question paper |
| `marks/`, `marks/<paper id>/` | GET, PUT | Papers; draft `{version, entries}` |
| `marks/<paper id>/submit/`, `marks/<paper id>/corrections/` | POST | Submit; `{reason, changes}` |
| `students/`, `students/<id>/`, `students/<id>/remarks/` | GET, POST | Progress and remarks |
| `notices/`, `notices/<id>/`, `notices/<id>/submit/` | GET, POST, PUT | Class announcements |
| `events/`, `leave/` | GET | Events; own attendance, balance and leave |
| `notifications/` | GET, POST | History; mark all read |
| `messages/`, `messages/recipients/`, `messages/<id>/replies/` | GET, POST | Conversations |
| `files/`, `files/<id>/` | POST, GET | Private upload and download |
| `settings/`, `settings/password/`, `settings/sessions/` | GET, PATCH, POST, DELETE | Preferences, password, sign-ins |

Request kinds: `contact_correction`, `allocation_change`, `schedule_change`, `exam_issue`, `student_referral`, `safeguarding`, `leave`.

## Simulated boundaries

Everything here is in `backend/apps/integration/`. Faculty code reads it only through `directory.py`, so that file is the main place to change when the real module arrives.

| Boundary | Real owner | Faculty needs | Faculty gives |
|---|---|---|---|
| Staff record, term, classes, allocations | Admin | Staff member for a user, current term, class and subject pairs | Change requests |
| Students, guardians, enrolment | Admin (admissions) | Roster on a date, contacts that are allowed | Referrals, concerns |
| Timetable and substitutions | Admin (academics) | Lessons, periods, who covers | Change requests |
| Exams, papers, duties, grade rules | Admin (exams) | Date, room, highest mark, pass mark, bands | Marks, question papers, issues |
| Approvals | Admin | Approve or reject with a note | `ReviewRequest` rows, submitted mark sheets |
| Homework hand-in, reading published work | Students | Submissions | Published assignments, resources, returned grades |
| Published results, attendance, messages | Parents | Replies | Published results, attendance, reviewed messages |
| Leave balance, staff attendance | Admin (staff) | Days allowed and used, daily status | Leave requests |
| Message delivery | Admin (communication) | Delivery status | Reviewed messages. Nothing is sent outside today |
| Private file storage | Infrastructure | Storage with access control | Files. Today they are in PostgreSQL, 5 MB each |

## Backup and recovery

The database holds everything, including uploaded files, so one PostgreSQL backup covers the module. Production needs a daily backup, a tested restore and a retention period for student records. None of these exist yet. Demo data needs no backup: run `seed_faculty_demo --reset`.

## What the team needs to decide

1. **Merge `dev/admin` into `main`.** Faculty is built on its foundation, copied from commit `09c785f` as a commit of its own. Until it is merged, `main` cannot run this module. When `main` is pulled into `dev/faculty` afterwards, Git will report conflicts in the shared files that Faculty changed (item 2): keep both sides.
2. **Review the shared files changed for Faculty:** `backend/config/settings.py` (four apps), `backend/config/urls.py` (four includes), `frontend/components/layout/` (phone layout, new `MobileNav`, and optional `search`, `notifications` and menu `group`; portals that do not use them look the same as before), new keys under `nav` and `layout` in both messages files, new `backend/pyproject.toml` (Ruff, 110 columns), and one word in `frontend/e2e/foundation.spec.ts` (`exact: true` for the Home link, because Faculty's menu also has Homework).
3. **Finance's branch has its own versions of the accounts, students and academics models.** They conflict with the foundation. Agree on one before either branch merges.
4. **Admin:** real tables for the boundaries above, an approval inbox, and account activation and password reset links.
5. **Accounts:** password change and "sign out other devices" are in the Faculty module only because the shared accounts app does not have them. They should move.
6. **Search and bell:** Faculty passes its own to the shared top bar. Other portals still show the shared placeholders and can do the same.

## Burmese text to review

An AI wrote the Burmese in the `faculty` section of `frontend/messages/my.json`. A native-speaking teacher must review it. Start with:

- Attendance words: တက် / နောက်ကျ / ပျက် / ခွင့်, and "Mark the rest present": ကျန်သူများကို တက် ဟု မှတ်မည်
- Status words: မူကြမ်း, ထုတ်ပြန်ပြီး, ခွင့်မပြုပါ, ပြင်ဆင်ရန် ပြန်ပို့ထား
- Exam words: စာမေးပွဲ ကြီးကြပ်သူ, စာမေးပွဲ ကြီးကြပ်ရေးမှူး, မေးခွန်းလွှာ
- Leave types: ရှောင်တခင်ခွင့်, ဆေးလက်မှတ်ခွင့်, လုပ်သက်ခွင့်
- Safeguarding: ကလေးသူငယ် ဘေးကင်းရေး, and the instructions beside it
- Grade names (ပဉ္စမတန်း and so on) against the names your school uses

## Known limits

- The browser draws the date picker and the "Choose file" button, so they follow the browser's language, not the portal's.
- Unsaved attendance and marks survive changing page or language, but not closing or reloading the tab. Student data is not kept in browser storage on purpose.
- What a person typed is shown as written. It is not translated.
- `next/font/google` needs internet during a production build.

## Tests

```powershell
cd backend
.venv\Scripts\python.exe -m pytest
.venv\Scripts\python.exe manage.py check
.venv\Scripts\python.exe manage.py makemigrations --check --dry-run

cd ..\frontend
npx tsc --noEmit
npm run lint
npm test
npx playwright test -c playwright.faculty.config.ts
```

Run the Playwright command on its own: together with other heavy work, a laptop can become too slow for it. It needs PostgreSQL and Google Chrome. It builds the frontend for production and starts its own servers on ports 3100 and 8100 with a separate database, `zeeqwat_e2e`, which it rebuilds each time. Your demo data is not touched. It also runs the shared foundation tests.

Last full run, 27 December 2026:

| Check | Result |
|---|---|
| Backend tests (69 Faculty, 46 shared), new database | 115 passed |
| Frontend unit tests | 84 passed |
| Browser tests (15 Faculty, 13 shared) on the production build | 28 passed |
| Type check, ESLint, Ruff on Faculty code, Django check, migration check | No problems |

The browser tests cover the attendance path from dashboard to approved correction, assignments, marks, search, every page in both languages, a 360 px phone, the keyboard, a failed save, and refused access. Screenshots with fictional data are in `screenshots/`.

## Next step

After `dev/admin` is merged into `main`: pull `main` into `dev/faculty`, run the tests above, then open a pull request for Faculty. After that, replace the first boundary (staff, classes and allocations) with Admin's real tables in `directory.py`.
