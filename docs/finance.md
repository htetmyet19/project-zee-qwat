# Finance module

Owner: Sai Leang Han, branch `dev/finance`. Pages: `frontend/app/finance`. API: `backend/apps/finance`. Burmese is the default language; English is one click away.

## Start it (Windows PowerShell)

PostgreSQL must be installed.

```powershell
# API, first terminal
cd backend
python -m venv .venv                                  # once
.venv\Scripts\pip install -r requirements-dev.txt     # once
.venv\Scripts\python setup_database.py                # once: makes the database and the .env in the project root
.venv\Scripts\python manage.py seed_demo              # once: a fictional school
.venv\Scripts\python manage.py runserver

# Site, second terminal
cd frontend
npm install                                           # once
npm run dev
```

Open http://localhost:3000. Demo accounts: `admin`, `manager`, `accountant`, `cashier`, password `demo-1234`. They are for development only: the admin will create and assign the real users.

After pulling model changes run `manage.py migrate`. If the API is not on port 8000, set `NEXT_PUBLIC_API_URL` in the terminal before `npm run dev` or `npm run build`; Next.js does not read the root `.env`.

## Who can do what

| | Cashier | School clerk (`accountant`) | Manager | Admin |
|---|---|---|---|---|
| Take payments, ask for refunds and expenses | yes | yes | yes | yes |
| Confirm transfers, bill, prepare payroll and budgets | | yes | yes | yes |
| Approve within the limits in Settings, close months | | | yes | yes |
| Approve fee structures, payroll, budgets, settings, anything over a limit | | | | yes |

The school clerk uses Finance every day but cannot approve. Nobody can approve their own request, including the admin, so a school needs two people with approval roles.

## Rules the code enforces

- Every amount goes through `ledger.post()`: balanced, in an open period, never in a closed cash drawer.
- Posted records cannot be deleted. Mistakes are fixed by a credit note, a receipt cancellation or a journal reversal.
- Every API view extends `SchoolViewSet`, which filters by the user's school and refuses any action without a role list.
- All approval rules are in one table: `KINDS` in `apps/finance/approvals.py`.

## Shared code that Finance needed

No shared code existed yet, so this branch holds a first version of it. **The team should agree on it before it is merged into `main`.**

| Part | What is there | Owner |
|---|---|---|
| `backend/config` | Settings, URLs | Git lead |
| `apps/accounts` | Custom user with a role, sign in and out | Htet Myet |
| `apps/schools` | School, branch, backup commands | Htet Myet |
| `apps/audit` | Audit log | Htet Myet |
| `apps/academics`, `apps/students`, `apps/faculty` | Only the fields Finance reads | Htet Myet |
| `apps/common` | Error messages, school filter, shared helpers. Not in the app list of the README | to decide |
| `frontend/components/ui`, `components/layout`, `app/login`, `lib` | Shared components, sign-in page, languages, API calls | Git lead |

Extend these models; do not make second copies.

- **Faculty:** payroll needs one approved `StaffAttendance` row per person per month.
- **Parents:** `GET /api/finance/my-children` returns balances, receipts and messages for the signed-in guardian's own children.
- **New school:** call `ledger.setup_school(school, date)` to create its accounts, fee types and settings.
- **Texts:** write each text once with `t("English", "မြန်မာ")` from `useLang()`.

## Theme

Sizes, fonts and status colours come from `frontend/styles/theme.css`. **Finance uses the Padauk colours instead of the team's Thanaka.** They are in one block at the top of `app/globals.css`; `app/icon.svg` and the Excel header in `sheets.py` repeat the green. `globals.css` is loaded by every portal, so the team must agree on this before it is merged into `main`. To go back to Thanaka, delete the block and change those two values.

## Excel files and printed papers

- **Out:** *Excel files → Get data* gives any list for chosen dates. Long lists also have *Open this list in Excel*. Users only get lists they may open on screen.
- **In:** *Excel files → Add data* takes payments, bills, salaries and suppliers, at most 300 rows. One wrong row stops the whole file; rows already recorded are skipped.
- Invoice, receipt, payslip and payment voucher share one A4 letterhead in `components/finance/Paper.tsx`. Bank and wallet numbers come from *Settings*.

## Backups

```powershell
cd backend
powershell -ExecutionPolicy Bypass -File schedule_backup.ps1       # once: a backup every day at 18:00
.venv\Scripts\python manage.py backup                              # a backup now
.venv\Scripts\python manage.py restore_backup "C:\path\file.zip"   # into a new database; the present data stays
```

Each backup holds the database and the private files and is restored once to prove that it works. The last 30 are kept in `ZeeQwat backups` in the user folder. Set `BACKUP_DIR` in `.env` to a USB or network drive. The files are not encrypted, so keep them private.

## Tests

```powershell
cd backend;  .venv\Scripts\python -m pytest -n 4
cd frontend; npm run typecheck
cd frontend; npm run e2e        # needs both servers, Chrome and fresh demo data
```

## Different from the plan

No shadcn/ui, Docker or Nginx yet. PDFs are made with the browser's print window. Budgets are per school, not per department.
