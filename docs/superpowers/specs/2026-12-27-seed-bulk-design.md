# Bulk demo accounts (`seed_bulk`)

**Owner:** Htet Myet (Admin) · **Status:** approved 2026-12-27 (small change; short design)

## Why

The owner wants **50 demo accounts for each school role**, so the app can be tried with real volume: lists, search and paging; signing in as many different users; the Students page and class lists filled up.

## What

- A separate, **opt-in** command: `python manage.py seed_bulk`, run after `seed_demo`. The normal `seed_demo` and every existing test stay exactly as they are, so nothing that pins today's counts changes.
- **250 accounts in Demo Private School:** 50 each for school admin, finance, faculty, student and parent. Super admin is a single platform account, so it isn't included.
  - Emails: `bulk-admin-001@demo.zeeqwat.test` … `-050`, and the same for `bulk-finance-`, `bulk-teacher-`, `bulk-student-` and `bulk-parent-`. They never clash with `teacher1`, `student1` and the other `seed_demo` accounts.
  - Password: the usual `Demo-pass-2026`, hashed once and reused, like `seed_demo`. The accounts are active and can sign in.
  - Names: realistic Myanmar names (English spelling in `full_name`).
- **The 50 bulk students also get student records:**
  - admission numbers `BULK-0001` … `BULK-0050`
  - a Burmese name in `name_my`, a date of birth and a gender
  - each linked to its `bulk-student-NNN` login
  - each enrolled in a current-year section of Demo Private School, spread round-robin across all sections, from the year's start date
  - roll numbers left empty, so they never clash with the seeded roll numbers
- **Finance bulk accounts** have no `FinanceMember` row, so they are clerks, Finance's default. Bulk teachers, parents and admins are accounts only. Teacher allocation and parent-child links are out of scope; links come with the later Guardians slice.
- **Safe to run again:** the same rows are updated, never duplicated, all in one transaction.
- **`seed_bulk --remove`** deletes exactly the bulk data: the `BULK-*` enrolments and student records, then the `bulk-*@demo.zeeqwat.test` accounts. It leaves the `seed_demo` data untouched. If something still points at a bulk account and blocks deleting it, that account is deactivated instead, and the command says how many.
- If Demo Private School or its current year with sections is missing, the command stops with: "Run `python manage.py seed_demo` first."
- It prints one summary line, and the backend README gets a short section.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| **A. A separate `seed_bulk` command** | Opt-in; existing seed, tests and e2e unchanged; easy to remove. | **Chosen** (owner approved) |
| B. Put the accounts in `seed_demo` | Always there, but breaks the tests that pin seeded counts (`test_seed_demo.py`, the dashboard e2e). It also slows every seed, and they couldn't be removed. | Rejected |
| C. A `seed_demo --bulk` flag | Same code path as `seed_demo`, but it tangles two jobs in one command and in its tests. | Rejected |

## Left to the builder

- The list of Myanmar names (both spellings) and how dates of birth and genders vary.
- The exact wording of the summary line and the README section.
- The test layout, in `backend/tests/test_seed_bulk.py`.
