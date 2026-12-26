# Students module: development progress

> **Work in progress. This module is not finished.** Most pages show sample data.

**Owner:** Htun Lwin Oo · **Branch:** `dev/students` · **Last updated:** 27 December 2026 · **Demo:** 30 December 2026

To run it, see "Preview the Students module" in the [root README](../../../README.md). Rules, API contracts and open team questions are in [requirements-and-api-contracts.md](requirements-and-api-contracts.md).

## Where things stand

### Working with the real database

- Login, logout, session and the student's name and school. These come from the shared foundation, not from this module.
- **Leave & Requests:** send, list, follow and cancel four types of request (leave, attendance correction, details correction, question about marks).
- Students see only their own requests, in their own school. The server checks this.
- Every submit, cancel and review is written to the audit log, without the student's reason.

### Partly done

| Feature | Done | Missing |
|---|---|---|
| Staff answers to requests | `review_request()` in `apps/student_portal/services.py`, tested | Staff screen and API. Today only code or the demo command can answer a request. |
| Guardian knows about leave | The student ticks a box | Real confirmation through the Parents module |
| Home | All buttons work; requests and name are real | Other facts are sample data |
| Burmese | Every page is translated | Review by a native speaker |

### Sample data only

The screens are finished enough to demo, but the records are invented (`frontend/app/students/_lib/mocks.ts`) and each page says so.

| Page | Waiting for |
|---|---|
| Timetable, School notices, My details | Admin |
| Attendance, Exams & Results | Faculty |
| School fees | Finance |

### Removed on purpose

Homework, assignments, learning resources, online submission, event registration, support tickets, GPA, letter grades and class rank. The product owner wants a simple portal that follows Myanmar high school practice. Don't add them back without asking.

## Known bugs and limits

1. **This branch does not run by itself.** It has only the Students files. `dev/students` has not merged `main` yet, where the shared foundation now is.
2. **Date boxes use the browser's format**, for example `12/27/2026`, even in Burmese.
3. **Overlapping leave is accepted.** A student can send two leave requests for the same days. There is also no limit on how old or how long a leave can be.
4. **Home counts waiting requests only among the newest 20.**
5. **Sample dates are fixed** to the 2026–2027 school year. After 13 January 2027 the "Next exams" list is empty.
6. **Text typed by students and staff is not translated**, so Burmese pages can show English notes.
7. **School rules need confirming with a school:** 75% attendance, distinction marks and school hours.

## Tests

Run on 27 December 2026 against the foundation at `886ddb8`. Its application code is the same as in `main` at `6b416f6`.

| Check | Result |
|---|---|
| Backend, Students | 34 passed |
| Backend, shared foundation with Students added | 57 passed |
| Frontend unit tests (whole app) | 105 passed |
| Type check, lint, production build | Passed |
| Browser: request flow, page access, menus, language | Passed |
| Browser: all 8 pages at 360, 768 and 1280 px, English and Burmese | Passed |
| Browser: login in Chrome and Edge | Passed |

The browser checks were local scripts and are **not in the repository yet**. The project's own Playwright suite (`npm run e2e`) was not run for this module.

## Roadmap

1. **Join the foundation.** Merge `main` into `dev/students`, then follow "Integrating" in the contracts document. This fixes bug 1.
2. **Demo on 30 December.** Get the Burmese text reviewed and practise the demo.
3. **Agree the open questions** with the team: the Student record, who answers requests, and the school rules.
4. **Staff review.** API and screen for approving or rejecting requests.
5. **Real data, one page at a time.** In `_lib/services.ts`, change one hook from sample data to the real API. Suggested order: My details, Timetable, Attendance, Exams & Results, School fees, School notices.
6. **Guardian confirmation** with the Parents module.
7. **Fix bugs 2 to 4**, and move the browser checks into `frontend/e2e/`.
8. **Later:** leave documents, report card and receipt downloads, password change.

## Resuming work

- Start here, then read `docs/team-guide.md` on `main`.
- `frontend/app/students/_lib/school-rules.ts`: pass mark, distinctions, minimum attendance.
- `frontend/app/students/_lib/services.ts`: the only place pages get read-only data.
- `frontend/app/students/_lib/requests.ts`: the real requests API.
- `frontend/app/students/_messages/`: all English and Burmese text. A test checks that both match.
- `backend/apps/student_portal/services.py`: every change to a request goes through here.
- Update this file at the end of each session.
