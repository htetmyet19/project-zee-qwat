# Students module: requirements and API contracts

**Owner:** Htun Lwin Oo · **Branch:** `dev/students` · **Status:** draft for team review, 27 December 2026

What is finished and what is not: [progress.md](progress.md).

Teammates: check **What each module provides** for your module, and **Decisions needed**.

## Rules

- Students only read official records. Admin, Faculty and Finance own them.
- To change a record, a student sends a request. Authorised staff make the change.
- The server takes the student's identity from the login, never from an ID in the URL or body.
- School filtering alone is not enough: every query also filters by student. Another student's record returns 404.
- Unpublished results are sent without marks, not hidden by the frontend.
- Students don't pay online. They show the invoice to a guardian, and Finance verifies the payment.

## Myanmar high school rules

For Grades 10 to 12 of basic education. The numbers live in `frontend/app/students/_lib/school-rules.ts`. **Confirm the ones marked * with a school before real use.**

- Six exam subjects: Myanmar, English and Mathematics, plus three of Physics, Chemistry, Biology, Geography, History and Economics.
- Each subject is out of 100. The pass mark is 40, and one failed subject fails the exam.
- Distinction (ဂုဏ်ထူး)*: 80 in Mathematics, Physics and Chemistry; 75 in other subjects.
- No letter grades, GPA or class rank.
- Minimum attendance*: 75%. Late counts as at school, leave does not, and the percentage is rounded down. The Parents module counts the same way.
- Eight periods a day, 8:45 to 15:45*.
- Leave works like a leave letter: a reason, the dates, and a statement that the parent or guardian knows.
- NRC, religion and ethnicity are not collected. This portal has no need for them.

## Features

The portal has eight pages, made for people with little experience of apps: large buttons, short sentences, and English or Burmese. "Sample" means the screen is built, but shows labelled sample data until the owner's API exists.

| Page | Shows | Data |
|---|---|---|
| Home | One large button per page with its key fact; today's lessons | Sample, except name and requests |
| Timetable | Lessons for a chosen day, lunch, public holidays | Sample |
| Attendance | Percentage, warning below the minimum, days not present | Sample |
| Exams & Results | Exam dates; marks with pass or distinction | Sample |
| School fees | Balance, fees to pay, how to pay, receipts | Sample |
| Leave & Requests | Leave, attendance correction, details correction, question about marks | **Real, stored in the database** |
| School notices | Notices, newest first | Sample |
| My details | Student, parents, class, subjects and teachers; where to get help | Sample, except name and school |

### Changed from the module document

The product owner asked for a simple module that follows Myanmar high school practice.

- **Removed:** assignments and homework, learning resources, online submission, event registration, support tickets.
- **Merged:** Results into Exams & Results; Profile, Academic Information and Support into My details; Settings into the shared profile menu, which has the language switch.
- **Not built yet:** staff review screen, real guardian confirmation, leave documents, report card and receipt downloads, password change.

## Real API: requests

Student login only. Signed-out users get 401; other roles get 403.

| Endpoint | Purpose |
|---|---|
| `GET /api/student/requests/?page=1` | Own requests, newest first, 20 per page |
| `POST /api/student/requests/` | Submit |
| `GET /api/student/requests/{id}/` | One request |
| `POST /api/student/requests/{id}/cancel/` | Cancel while pending, otherwise 400 |

```json
{
  "id": 1,
  "type": "leave",
  "start_date": "2027-01-11",
  "end_date": "2027-01-12",
  "leave_reason": "family",
  "guardian_informed": true,
  "reason": "",
  "status": "pending",
  "review_note": "",
  "created_at": "2026-12-26T09:00:00Z",
  "closed_at": null
}
```

- `type`: `leave`, `attendance_correction`, `details_correction`, `result_query`
- `status`: `pending`, then one of `approved`, `rejected`, `cancelled`
- Leave needs both dates, a `leave_reason` (`sick`, `family`, `religious`, `other`) and `guardian_informed: true`. `reason` is optional unless `leave_reason` is `other`.
- `guardian_informed` is the student's own statement. It is not the guardian's confirmation.
- An attendance correction needs `start_date`. All types except leave need `reason`.
- **Staff review:** call `review_request()` in `apps/student_portal/services.py`. It checks the school, locks the row and writes the audit log. Don't edit the table directly. Only school admins may review for now.

## What each module provides

These endpoints are **proposals**. Exact fields are in `frontend/app/students/_lib/types.ts`. Dates are `YYYY-MM-DD`; money is whole kyats.

| Owner | Endpoint | Returns |
|---|---|---|
| Admin | `GET /api/student/details/` | Student number, roll number, class, class teacher, parents' names, date of birth, guardian phone, address, subjects with teachers |
| Admin | `GET /api/student/timetable/` | Lessons for the week, and school holidays |
| Admin | `GET /api/student/notices/` | Notices, newest first |
| Faculty | `GET /api/student/attendance/` | Date and `present`, `late`, `absent` or `excused` |
| Faculty | `GET /api/student/exams/` | Published papers with date, time and room |
| Faculty | `GET /api/student/results/` | Marks out of 100, only when `published` is true |
| Finance | `GET /api/student/invoices/` | Amount, paid, due date |
| Finance | `GET /api/student/payments/` | Verified payments with receipt number and method |

Text written by the school is `{ "en": "...", "my": "..." }`. Subjects are fixed IDs such as `mathematics`.

Proposed split: the owner provides the models and data. Students writes these read-only endpoints in `student_portal`, unless the owner prefers to.

## Integrating with the foundation

The foundation is in `main` since 26 December 2026. After merging `main` into `dev/students`:

1. Add `"apps.student_portal"` to `INSTALLED_APPS` in `backend/config/settings.py`.
2. Add `path("api/student/", include("apps.student_portal.urls"))` to `backend/config/urls.py`.
3. Run `manage.py migrate`, `seed_demo`, then `seed_student_demo`.
4. In the merge, keep the Students versions of `frontend/app/students/page.tsx` and `layout.tsx`. The foundation has placeholders there.
5. Move the text from `frontend/app/students/_messages/` into the shared `messages/en.json` and `my.json`, as the team guide asks. Check the `nav` keys against the other portals first.

Sample data is refused in production builds unless `NEXT_PUBLIC_STUDENT_SAMPLE_DATA=1`. Never set that on a real deployment.

## Decisions needed

| Question | Who |
|---|---|
| How should shared code format Burmese dates? Chrome on Windows has no Burmese date data; see `frontend/app/students/_lib/display.ts`. | Admin |
| Who builds the Student record, linked one-to-one to `accounts.User`? Finance has its own `students` and `academics` apps on `dev/finance`. | Admin, Finance |
| Should Parents drop homework and A–D grades, and use the same lesson times and mark rules as Students? | Parents |
| Are the minimum attendance and distinction marks right, and may each school change them? | Schools |
| Who checks the Burmese text? It needs a native speaker's review. | All |
| How do students without an email log in? | Admin |
| Who reviews each request type, and who builds that screen? | Admin, Faculty |
| When must a guardian confirm leave? | Parents, schools |
| Who receives safeguarding reports, and how is a report about a staff member kept from that person? | Schools |
| Where are files stored, and what types and sizes are allowed? | All |
