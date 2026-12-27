# Faculty module, phase 1

Status on 28 December 2026. The module reaches `main` in two pull requests, as agreed in issue #8:

| Pull request | Status | What |
|---|---|---|
| PR 1 (#14) | merged | All 13 Faculty screens in English and Burmese, on sample data |
| **PR 2** | this one | The Faculty backend on Admin's academic tables, and the screens connected to it. The sample data is gone |

## Run it

Follow "Run locally" in the root README. After `seed_demo`, also run this from `backend/`:

```bash
.venv/Scripts/python manage.py seed_faculty_demo
```

It adds attendance, homework, two exams, marks and requests for the four demo teachers, on the classes and students of `seed_demo`. It runs once: a second run changes nothing. Sign in at http://localhost:3000 as `teacher1@demo.zeeqwat.test` (password `Demo-pass-2026`).

## The 13 components

| # | Component | Page | Works | Not yet |
|---|---|---|---|---|
| 3.1 | Account and profile | `/faculty/profile` | Name, school, phone, email; phone correction request | Staff record, photo |
| 3.2 | Classes and subjects | `/faculty/classes` | Classes, subjects, class teacher, student lists, earlier years, change request | |
| 3.3 | Timetable | `/faculty/timetable` | "Coming soon" | Everything: no timetable tables yet |
| 3.4 | Student attendance | `/faculty/attendance` | Daily register, lock, correction, totals | Attendance per period, offline saving |
| 3.5 | Homework | `/faculty/assignments` | Draft, publish, check, return, private attachments | Handing in (Students portal) |
| 3.6 | Teaching files | `/faculty/resources` | Notes, worksheets, approved links, archive, download | |
| 3.7 | Exams | `/faculty/exams` | Schedule, duties, question paper, issue report | A screen to create exams |
| 3.8 | Marks and results | `/faculty/marks` | Draft, checks, submit, lock, correction | Review and publishing screen for the school office |
| 3.9 | Student records | `/faculty/progress` | Attendance, marks, homework, remarks, support request | Charts |
| 3.10 | Announcements and events | `/faculty/announcements` | "Coming soon" | Everything: no owner yet |
| 3.11 | Staff attendance and leave | `/faculty/leave` | Leave request with a document | Own attendance, leave balance |
| 3.12 | Communication and support | `/faculty/messages` | "Coming soon" | Everything: no owner yet |
| 3.13 | Settings and privacy | `/faculty/settings` | Language | Password and signed-in devices |

"Coming soon" uses the shared page, so no screen shows pretend data. The PR 1 screens for these parts stay in Git history (`02fc757`).

## Rules the backend keeps

- **Admin's tables are the only source.** Years, terms, classes, subjects, allocations, students and enrolments are read through `apps/academics/selectors.py` and `apps/students/selectors.py`, and only in `teacher_portal/directory.py`.
- **Access.** Signed out: 401. Any role but Faculty: 403. A record of another school, or of a class the teacher does not teach: 404. An ID in a request never gives access.
- **Attendance** may be taken by any teacher of the class, for a day of the current term up to today. It is locked when submitted. Only the class teacher is reminded on Home, Monday to Friday.
- **Marks** can be entered only by the teacher of that subject in that class, for the students enrolled on the exam day. A colleague sees them only after the results are published.
- **Corrections** to locked attendance or marks, and every other request, wait for the school office. The original stays until then.
- **Files** are private: at most 5 MB, only PDF, PNG, JPG, DOCX or PPTX, checked by their content. Each download is checked again.
- **Links** in teaching files must be `https` and on an approved site (now `wikipedia.org` and `khanacademy.org`, fixed in the code).
- Submitting, publishing, returning, remarks and requests are written to the shared audit log, without marks or reasons.

## How the code is organised

| Backend app | What it holds |
|---|---|
| `apps/teacher_portal` | Home, classes, student records, requests, private files, shared rules |
| `apps/attendance` | Daily registers |
| `apps/assignments` | Homework, hand-ins, teaching files |
| `apps/examinations` | Exams, papers, duties, mark sheets |

All paths start with `/api/teacher/` and are listed in the API docs (`/api/docs/`). Errors have the form `{code, params, fields}`. The texts for the codes are in `faculty.errors` in the messages files, and a unit test fails when one is missing. Record IDs are sent as text.

For the school office there are two Python functions, and no page yet:

- `apps.teacher_portal.decisions.decide(admin, request_id, approve, note, ip)` approves or refuses a request. Approving a correction changes the record.
- `apps.examinations.services.review_sheet(admin, sheet_id, status, note)` returns, approves or publishes marks.

The screens are in `frontend/app/faculty/`. `_lib/api.ts` is the only file that talks to the API. `_lib/types.ts` has the shape of every answer.

## Made for teachers who are new to systems like this

- **Home** shows the next class whose attendance is missing, six large task buttons with what is waiting, and today's classes.
- **Search** (on Home for now) finds students, classes, homework and tasks. Before typing, it lists everything a teacher can do. It accepts English, Burmese, Burmese digits and short forms such as `4a`. It runs in the browser on lists the teacher may already see. The words behind each task are in `_lib/search.ts`: add the words your teachers really use.
- **Dates** are shown in words. Browsers write them as day/month or month/day, which is easy to misread.
- Teachers read "school office" (ကျောင်းရုံးခန်း) where the team says Admin.
- Things that are rarely needed are folded: past exams, finished marks, student lists, privacy.

## Shared files this pull request changes

| File | Change |
|---|---|
| `backend/config/settings.py` | Four apps added to `INSTALLED_APPS` |
| `backend/config/urls.py` | `path("api/teacher/", …)` |
| `backend/apps/audit/models.py` | 14 actions added to `AuditAction` |
| `frontend/lib/audit-format.ts` and its test | The same 14 actions, and the fields `date` and `status` |
| `frontend/messages/en.json`, `my.json` | The `faculty` block, and labels under `audit` |
| `README.md` | How to add the Faculty demo data |

## To decide with the team

1. **Exams.** Who creates exams, papers and duties: Admin or Faculty? The tables are here, but only the demo command fills them.
2. **School office screens.** Admin needs a page for teachers' requests and for reviewing marks. Until then, requests stay "waiting".
3. **Safeguarding.** The private concern form of PR 1 is held back until someone in the school office can read it. The screen tells teachers to speak to the principal.
4. **Homework hand-ins.** The `Submission` table is ready. The Students portal should write to it.
5. **File storage.** Finance, Students and Faculty each store files their own way. One shared app would be better.
6. **Timetable, announcements, messages, staff attendance and leave balance** need an owner and tables.
7. **Attendance reminders.** Is "class teacher only, Monday to Friday" right for your schools?
8. **Approved link sites.** Should each school choose its own?

Still open from PR 1, in shared files: a portal's own search box and notifications bell in the top bar, group headings in the sidebar, 44 px menu links on phones, password change and "sign out other devices".

## Burmese text to review

An AI wrote the Burmese in the `faculty` section of `frontend/messages/my.json`. A native-speaking teacher must review it. Start with:

- New in this pull request: the Home texts about attendance, "You are the class teacher" (သင်သည် အတန်းပိုင် ဖြစ်ပါသည်), the hint on the Leave page, the phone correction, the "speak to the principal" text on student records, and the 14 audit labels
- Attendance words: တက် / နောက်ကျ / ပျက် / ခွင့်, and "Mark the rest present": ကျန်သူများကို တက် ဟု မှတ်မည်
- Status words: မူကြမ်း, ထုတ်ပြန်ပြီး, ခွင့်မပြုပါ, ပြင်ဆင်ရန် ပြန်ပို့ထား
- Exam words: စာမေးပွဲ ကြီးကြပ်သူ, စာမေးပွဲ ကြီးကြပ်ရေးမှူး, မေးခွန်းလွှာ, စာမေးပွဲခန်း
- Leave types: ရှောင်တခင်ခွင့်, ဆေးလက်မှတ်ခွင့်, လုပ်သက်ခွင့်
- The two exam names and the instruction in `seed_faculty_demo.py`

## Known limits

- The browser draws the date picker and the "Choose file" button, so they follow the browser's language, not the portal's.
- Unsaved attendance and marks survive changing page or language, but not reloading the tab or the session ending. Student data is not kept in browser storage on purpose.
- What a person typed is shown as written. It is not translated.

## Tests

- Backend, from `backend/`: `.venv/Scripts/python -m pytest tests/faculty`
- Frontend, from `frontend/`: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`
- Browser, with both servers running: `npm run e2e`. The Faculty tests change data, so run them on fresh demo data (`seed_demo`, then `seed_faculty_demo`).

Last run, 28 December 2026, on a new database:

| Check | Result |
|---|---|
| Backend tests | 474 passed (83 of them Faculty) |
| `check`, `makemigrations --check`, API schema | No problems |
| Frontend unit tests | 531 passed |
| Type check, ESLint, production build | No problems |
| Browser tests | 63 passed (13 of them Faculty) |

The backend tests ran in three parts at the same time with a faster test-only password hasher, because the normal one takes long on a laptop.

Screenshots (fictional data) are in `screenshots/`.
