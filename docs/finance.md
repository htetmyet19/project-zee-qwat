# Finance module

Owner: Sai Leang Han, branch `dev/finance`. Pages: `frontend/app/finance`. API: `backend/apps/finance`. The top bar switches between Burmese and English.

## Start it

Set up the project as in the root README ("Run locally"). For Finance, load its demo data instead of `seed_demo` (it runs `seed_demo` first):

```powershell
cd backend
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py seed_finance
```

Then `npm install` in `frontend`. Demo accounts, password `Demo-pass-2026`:

| Email | Position in Finance |
|---|---|
| `finance@demo.zeeqwat.test` | School clerk |
| `cashier@demo.zeeqwat.test` | Cashier |
| `manager@demo.zeeqwat.test` | Finance manager |
| `admin@demo.zeeqwat.test` | School admin. Works in `/admin` and does not open `/finance` |

The finance accounts open in Burmese, because their `preferred_language` is `my`. All but the admin have the shared role `finance`. The position is a `FinanceMember` row, set in Django admin; without a row the person is a clerk.

## Who can do what

| | Cashier | School clerk (`clerk`) | Manager | Admin |
|---|---|---|---|---|
| Take payments, ask for refunds and expenses | yes | yes | yes | yes |
| Confirm transfers, bill, prepare payroll and budgets | | yes | yes | yes |
| Approve within the limits in Settings, close months | | | yes | yes |
| Approve fee structures, payroll, budgets, settings, anything over a limit | | | | yes |

The school clerk uses Finance every day but cannot approve. Nobody can approve their own request, including the admin, so a school needs two people with approval roles.

The school admin does not open `/finance`. The Admin portal will get a "Finance Oversight" page that calls the approval API: `GET /api/finance/approvals/` and `POST /api/finance/approvals/<kind>/<id>/approve/` or `/reject/`. These endpoints allow `school_admin`. Until that page exists, fee structures, payroll, budgets, settings and anything over a limit can only be approved through the API.

## Rules the code enforces

- Every amount goes through `ledger.post()`: balanced, in an open period, never in a closed cash drawer.
- Posted records cannot be deleted. Mistakes are fixed by a credit note, a receipt cancellation or a journal reversal.
- Every API view filters by the user's school and refuses any action without a list of positions.
- All approval rules are in one table: `KINDS` in `apps/finance/approvals.py`.

## Changes to shared code

**The Git lead should agree on these before the merge into `main`.**

| File | Change |
|---|---|
| `DashboardLayout.tsx`, `Header.tsx` | A portal may pass its own `search` and `notifications`; Finance finds students and lists the waiting work. The language switch moved from `ProfileMenu.tsx` to the top bar of every portal |
| `NotificationsMenu.tsx`, `LanguageSwitch.tsx` | The bell can show items and their number; the chosen language is marked at once |
| `Sidebar.tsx` | Links are not preloaded: each one asked Django who is signed in |
| `lib/api.ts` | File uploads keep the content type set by the browser |
| `styles/theme.css` | `--chart-1` and `--chart-2` |
| `playwright.config.ts`, `e2e/foundation.spec.ts` | Tests read the English texts; `E2E_BASE_URL` and `E2E_BROWSER` are optional |
| `config/settings.py`, `config/urls.py`, requirements | Finance apps, private uploads, backups, `openpyxl` |
| `apps/academics`, `apps/students`, `apps/faculty`, `apps/common` | Only the fields and helpers Finance needs. Extend these models; do not make second copies |

- **Faculty:** payroll needs one approved `StaffAttendance` row per person per month.
- **Parents:** `GET /api/finance/my-children/` returns balances, receipts and messages for the signed-in parent's own children.
- **New school:** call `ledger.setup_school(school, date)` to create its accounts, fee types and settings.

## Screens

Pages use the shared `DashboardLayout`, theme tokens and shadcn/ui. `components/finance/ui` holds thin wrappers, such as a form that shows server errors beside the field. Texts are in the `finance` part of both message files; `useLang()` in `lib/finance/i18n.ts` adds Burmese digits, money and dates. Follow `docs/i18n.md` for wording.

## Excel files and printed papers

- **Out:** *Excel files → Get data* gives any list for chosen dates. Long lists also have *Open this list in Excel*. Users only get lists they may open on screen.
- **In:** *Excel files → Add data* takes payments, bills, salaries and suppliers, at most 300 rows. One wrong row stops the whole file; rows already recorded are skipped.
- Invoice, receipt, payslip and payment voucher share one A4 letterhead in `components/finance/Paper.tsx`. Bank and wallet numbers and their QR codes come from *Settings*.
- KBZPay, AYA Pay, WavePay, CB Pay and MMQR are money accounts of kind `wallet`, each with its own ledger account. Only a manager or admin adds or changes one (`MethodForm.tsx`, `money-accounts/<id>/edit/`), because the QR code decides where the money goes; each change is in the audit log. There is no link to the payment companies: the clerk records the transfer number and a second person checks that the money arrived.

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
cd frontend; npm run lint; npm test
cd frontend; npm run e2e        # needs both servers and fresh demo data
```

## Different from the plan

PDFs are made with the browser's print window. Budgets are per school, not per department. Select fields are the plain browser ones. The shared sidebar does not fold away on a phone yet.
