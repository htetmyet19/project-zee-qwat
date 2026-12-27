# Faculty module, phase 1

Status on 27 December 2026. The module reaches `main` in two pull requests, as agreed in issue #8:

| Pull request | When | What |
|---|---|---|
| **PR 1** (this one) | now | All 13 Faculty screens in English and Burmese, on **sample data**. No backend. |
| **PR 2** | after PR 1 is merged | The Faculty backend, on Admin's tables. |

In PR 1 nothing is saved or sent. A label on every page says so. Changes stay in the browser's memory. Reloading the page, logging out or leaving the portal starts the demo again. Production builds refuse the sample data unless `NEXT_PUBLIC_FACULTY_SAMPLE_DATA=1` is set for a demo, the same rule as in the Students module.

## Run it

Follow "Run locally" in the root README, then sign in at http://localhost:3000 as `teacher1@demo.zeeqwat.test` (password `Demo-pass-2026`). The Faculty screens need no extra setup.

The demo is always Wednesday 30 December 2026, 8:40 in the morning. It tells the same story as the Parents sample data: Daw Hnin Wai teaches Mathematics to Aung Myat (Grade 11 A) and Su Myat Noe (Grade 10 B). Every teacher account sees this same demo.

## The 13 components

| # | Component | Page | Works with sample data | Not in PR 1 |
|---|---|---|---|---|
| 3.1 | Account and profile | `/faculty/profile` | Staff record, contact correction request | Photo |
| 3.2 | Classes and subjects | `/faculty/classes` | Classes, subjects, student lists, past term, change request | |
| 3.3 | Timetable | `/faculty/timetable` | Day and week, substitutions, change request | Printing |
| 3.4 | Student attendance | `/faculty/attendance` | Daily register, lock, correction, totals | Period registers, offline saving |
| 3.5 | Homework | `/faculty/assignments` | Draft, publish, check, return | Student side (Students module) |
| 3.6 | Teaching files | `/faculty/resources` | Notes, worksheets, approved links, archive | Storing or downloading files |
| 3.7 | Exams | `/faculty/exams` | Schedule, duties, question paper, issue report | |
| 3.8 | Marks and results | `/faculty/marks` | Draft, checks, submit, lock, correction | School office review and publishing |
| 3.9 | Student records | `/faculty/progress` | Attendance, marks, homework, remarks, support request | Charts |
| 3.10 | Announcements and events | `/faculty/announcements` | School and class news, own drafts, events, notification history | |
| 3.11 | Staff attendance and leave | `/faculty/leave` | Own attendance, balance, leave request | Check-in device |
| 3.12 | Communication and support | `/faculty/messages` | Guardian, student and office messages, private concerns | Real delivery |
| 3.13 | Settings and privacy | `/faculty/settings` | Language, notification choices | Password and signed-in devices ("coming soon") |

Requests, marks and messages that go to the school office stay "waiting", because nobody plays Admin in the sample.

## Made for teachers who are new to systems like this

- **Home** shows the next class, six large task buttons with what is waiting, today's classes and the two latest announcements.
- **Search** (on Home for now) finds students, classes, homework and tasks. Before typing, it lists everything a teacher can do. It accepts English, Burmese, Burmese digits and short forms such as `10a`. It runs in the browser on lists the teacher may already see, so it needs no new API and cannot show other classes. The words behind each task are in `_lib/search.ts`: add the words your teachers really use.
- **The menu** starts with daily work. Page titles are the same as the menu labels.
- **Dates** are shown in words. Browsers write them as day/month or month/day, which is easy to misread.
- Teachers read "school office" (ကျောင်းရုံးခန်း) where the team says Admin.
- Things that are rarely needed are folded: past exams, finished marks, own attendance history, privacy.

## How the code is organised

Everything is inside `frontend/app/faculty/`, like Parents and Students.

| File in `_lib/` | What it is |
|---|---|
| `api.ts` | The only place pages get data from: `useFacultyQuery`, `useSend`, `uploadFile`, `fileUrl` |
| `sample-api.ts` | Answers the same paths as the Faculty backend will, with the same error codes. Checks only what a screen shows |
| `sample-data.ts` | All fictional data |
| `types.ts` | The shape of every answer |
| `attendance.ts`, `marks.ts`, `dates.ts`, `digits.ts`, `errors.ts`, `search.ts` | Rules and helpers, with unit tests |
| `nav.ts`, `hooks/` | Sidebar items; formatting, unsaved-work warning, values in the address |

Pages that read the address (attendance, timetable, announcements, student records) have a `<Suspense>` boundary, and a wrong date in the address opens today. A confirm window gives the focus back to the button that opened it: pass that button's ref as `returnFocusTo`.

The list of paths is the `ROUTES` table in `sample-api.ts`.

Faculty uses the shared `Modal`, `ToneBadge`, `EmptyState`, `Loading` and `useUrlFilters`. It keeps a small `Card` and `QueryState` (loading, error with retry, or data) in `_components/ui.tsx`, because there are no shared ones yet. In a form window, once something is typed only Cancel closes it, so a stray tap outside does not throw the text away.

## Requests to the Git lead

Faculty needs these changes in shared files. PR 1 does not touch those files.

1. Let a portal pass its own search box to the top bar. `FacultySearch` is ready and sits on Home until then.
2. Let a portal pass its own notifications bell to the top bar. Faculty's bell is in Git history (`FacultyBell.tsx` at `9b95dc5`), and so are the password and sign-in texts.
3. Optional group headings in the sidebar (Faculty has 14 items).
4. Bigger tap targets (44 px) for menu links on phones.
5. Password change and "sign out other devices" in the shared `accounts` app.
6. Proposals: a shared Ruff configuration, and an isolated browser test run with its own database and ports.

One question about shared behaviour: when a session ends, `app/providers.tsx` clears everything and opens the sign-in page. A teacher who is typing marks at that moment will lose what was not saved. Should the app warn first, or keep the work until the same teacher signs in again?

## PR 2: the backend

The finished Django backend (attendance, homework, exams and marks, requests, private files, with 69 tests) stays in Git history at commit `3f275ce`. It had its own student and class tables, so it cannot go in as it is. PR 2 follows section 3e of issue #8: Admin's academic tables become the only source, read through Admin's helpers.

The academic setup is in `main` since 27 December (pull request #10), so PR 2 can start after PR 1 is merged. Its read helpers are in section 7a of `docs/team-guide.md`. The Git lead's comment of 27 December on issue #8 lists what it now covers, including terms, rooms, Burmese names and join dates, and which helper replaces each function of our `directory.py`.

To settle with the Git lead first:

- Who owns exams, papers and duties: Faculty or Admin.
- Student hand-ins (with the Students module), shared file storage, and class announcements.
- Record IDs: Admin uses numbers, these screens use text.

Then `_lib/api.ts` goes back to `apiFetch`, and `sample-api.ts` and `sample-data.ts` are deleted.

## Burmese text to review

An AI wrote the Burmese in the `faculty` section of `frontend/messages/my.json`. A native-speaking teacher must review it. Start with:

- Attendance words: တက် / နောက်ကျ / ပျက် / ခွင့်, and "Mark the rest present": ကျန်သူများကို တက် ဟု မှတ်မည်
- Status words: မူကြမ်း, ထုတ်ပြန်ပြီး, ခွင့်မပြုပါ, ပြင်ဆင်ရန် ပြန်ပို့ထား
- Exam words: စာမေးပွဲ ကြီးကြပ်သူ, စာမေးပွဲ ကြီးကြပ်ရေးမှူး, မေးခွန်းလွှာ
- Leave types: ရှောင်တခင်ခွင့်, ဆေးလက်မှတ်ခွင့်, လုပ်သက်ခွင့်
- Safeguarding: ကလေးသူငယ် ဘေးကင်းရေး, and the instructions beside it
- New in this pull request: the sample-data label, "Exam room" (စာမေးပွဲခန်း), and the "coming soon" text about passwords on the Settings page
- Grade names (ပဉ္စမတန်း and so on) against the names your school uses

## Known limits

- The browser draws the date picker and the "Choose file" button, so they follow the browser's language, not the portal's.
- Unsaved attendance and marks survive changing page or language, but not reloading the tab or the session ending. Student data is not kept in browser storage on purpose.
- What a person typed is shown as written. It is not translated.

## Tests

From `frontend/`: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`, and with both servers running `npm run e2e`.

Last run, 27 December 2026:

| Check | Result |
|---|---|
| Unit tests | 328 passed |
| Type check, ESLint, production build | No problems |
| Faculty browser tests (`e2e/faculty.spec.ts`) | 10 passed |
| Shared browser tests (`foundation`, `user-management`) | 23 of 24 pass. The teacher1 landing test fails until request 1 is in `main` |

The Faculty browser tests also fail if any page logs an error or calls `/api/teacher/`. On the development server of a slow laptop, two shared tests (the parent1 landing and "deactivated user cannot log in") ran past their 5-second limit while a page opened for the first time. Both pass on the production build.

Screenshots (fictional data) are in `screenshots/`.
