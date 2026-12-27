# Finance module

Owner: Sai Leang Han, branch `dev/finance`. Pages: `frontend/app/finance`. API: `backend/apps/finance`.

## What is in it

| Part | State |
|---|---|
| Account book, payment methods with QR codes, months and years, settings, approvals, expenses, budgets, counting the money, reports | Ready |
| Fee prices, bills, payments, who still owes, discounts, refunds, Excel files | Ready. Uses the students, years and grades of the Admin module |
| Salaries, messages to parents, `my-children/` for the Parents portal | Waits for the staff and guardian records of the Admin module |

The menu shows Salaries with a "Soon" tag.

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

| | Cashier | School clerk (`clerk`) | Manager | School admin (API only) |
|---|---|---|---|---|
| Take payments, print receipts, ask for refunds and more time | yes | yes | yes | |
| Record expenses, pay approved ones, count the cash | yes | yes | yes | |
| Send bills, check transfers, prepare fee prices and discounts, add data from Excel | | yes | yes | |
| Prepare budgets, write account records, compare with the bank | | yes | yes | |
| Read every list and report | | yes | yes | yes |
| Close months, change payment methods | | | yes | |
| Approve within the limits in Settings | | | yes | yes |
| Approve fee prices, budgets, settings, anything over a limit or a budget | | | | yes |

The school clerk uses Finance every day but cannot approve. Nobody can approve their own request, including the admin, so a school needs two people with approval roles.

The school admin does not open `/finance`. The Admin portal will get a "Finance Oversight" page that calls the approval API: `GET /api/finance/approvals/` and `POST /api/finance/approvals/<kind>/<id>/approve/` or `/reject/`. A school admin may read everything and use these endpoints; every other write answers 403 (`FinanceAction` in `access.py`). Until that page exists, budgets, settings and anything over a limit can only be approved through the API.

## Rules the code enforces

- Every amount goes through `ledger.post()`: balanced, in an open period, never in a closed cash drawer.
- Posted records cannot be deleted. Mistakes are fixed by a reversal.
- Every API view filters by the user's school and refuses any action without a list of positions.
- All approval rules are in one table: `KINDS` in `apps/finance/approvals.py`.
- Whether an expense is over the budget is checked when it is sent, at the decision, and for all waiting expenses after each approval of an expense or budget.
- `history.audit()` writes to the shared audit log as `{field: [before, after]}`.

## Students and fees

- Finance reads the students of the Admin module and never writes to them. Who is in a grade comes from `students_in_grade()`, the first year from `admission_year()`, and the class shown on screen from `apps/finance/pupils.py`.
- A fee price belongs to one grade and one school year and is split into installments. The admin approves it, then the office starts using it. A newer price replaces the older one; an installment is billed once per student and year.
- **Joining during the year:** the installments together stand for the whole school year. A student pays only the part from the month of joining, so in a year from June to March someone who comes in November pays 50%. One-time fees are paid in full. The school can switch this off for a fee price (`part_year`). To bill a newcomer, send the earlier payments to the grade again: everyone else is skipped.
- A student who left is not billed any more, but the family can still pay what it owes.
- Money goes to the oldest bill first unless the cashier chooses. What is left over is kept as an advance and used for the next bill.
- A transfer needs its number, and a second person checks it before a receipt is made.
- Reminders to families wait for the guardian records. Until then the office writes a note on the bill.

## Changes to shared code

| File | Change |
|---|---|
| `config/settings.py`, `config/urls.py` | The Finance app, `MEDIA_ROOT` and the upload limit for private files, two names in the API schema |
| `requirements.txt`, `package.json` | `openpyxl` (bank files and Excel reports) and `recharts` (charts) |
| `styles/theme.css` | `--chart-1` and `--chart-2` |
| `e2e/foundation.spec.ts` | Finance left the list of placeholder portals; `e2e/finance.spec.ts` checks its first page |

- **New school:** call `ledger.setup_school(school, date)` to create its accounts, kinds of fees and expenses, and settings.

## Screens

Pages use the shared `DashboardLayout`, theme tokens and shadcn/ui. `components/finance/ui` holds thin wrappers, such as a form that shows server errors beside the field. Texts are in the `finance` part of both message files; `useLang()` in `lib/finance/i18n.ts` adds Burmese digits, money and dates. Follow `docs/i18n.md` for wording.

## Files, papers and payment methods

- Most lists and all reports are saved as Excel files. *Excel files* saves several lists at once and adds payments, bills and suppliers from a file: it shows what will happen first, and saves all rows or none (`sheets.py`).
- A bank statement (Excel or CSV) is read on *Count the money*; lines that are already there are skipped.
- Bills, receipts and payment vouchers use the A4 letterhead in `components/finance/Paper.tsx`.
- KBZPay, AYA Pay, WavePay, CB Pay and MMQR are money accounts of kind `wallet`, each with its own ledger account. Only a manager or admin adds or changes one (`MethodForm.tsx`, `money-accounts/<id>/edit/`), because the QR code decides where the money goes; each change is in the audit log. There is no link to the payment companies.

## Tests

```powershell
cd backend;  .venv\Scripts\python -m pytest -W error
cd frontend; npm run lint; npm test
cd frontend; npm run e2e        # needs both servers and fresh demo data
```

## Different from the plan

PDFs are made with the browser's print window. Budgets are per school, not per department. Select fields are the plain browser ones. The shared sidebar does not fold away on a phone yet.
