# Admin slice 4: Finance Oversight

**Owner:** Htet Myet (Admin module) · **Status:** approved 2026-12-27 · **Builds on:** Finance core (PR #7, Sai Leang Han) and the shared Admin foundation, both on `main`.

## Why

The owner decided that school admins don't open the Finance portal. They oversee Finance from the Admin portal instead (Admin component **1.9 Finance Oversight**). Finance's rules already make the school admin the top approver: budgets and Finance settings always need the admin, and so do expenses that are over budget or over the expense limit. Today a school admin can only approve those **through the API**, so Finance can't really run day to day.

This slice gives the admin one page to **approve or reject what's waiting**, see **where the money is**, and **read the Finance reports**, without copying any Finance logic into Admin.

## Goals

- A new page, **`/admin/finance`**. The sidebar's "Finance" item becomes built (it's "Soon" today). The page has three tabs:
  1. **Approvals** (the default)
     - Everything waiting for a decision, newest first. Each row shows the type, what it is (for example "Expense · Stationery"), the amount, who asked and when.
     - A **"Needs you"** badge on items only an admin may decide. A filter by type.
     - Opening a row shows the key facts of that request, plus a link to the receipt or evidence file for an expense. Then **Approve**, or **Reject with a reason** (the reason is required).
  2. **Money** (read-only)
     - The balance of each active payment method (cash office, bank, KBZPay, AYA Pay and so on) and the total.
     - This month's spending.
     - Spending against this year's budget (planned vs used).
     - The list of budget lines that are over.
     - The number of approved expenses still waiting to be paid.
  3. **Reports** (read-only)
     - Pick a report: income, cash flow, trial balance, or budget vs actual.
     - Pick a date range (default: the first of this month to today, like Finance).
     - See the table with its totals, and **Download Excel**.
- The **Admin dashboard** gets a card, **"Finance approvals waiting: N"**, that links to the Approvals tab.
- Everything is bilingual (English + Burmese), works at 390 px and reuses the shared components.

## Non-goals (for now)

- Views for fees, collections, outstanding balances, discounts, refunds and payroll. Those Finance features aren't on `main` yet; they come with Sai's Finance PR 2 and PR 3, and get Oversight views then.
  - Approvals for those features (refunds, discounts, fee structures, payroll) will use the same approval API. So **they appear in the Approvals tab automatically**, as long as the tab shows any type it doesn't know with the title the API gives.
- Any Finance action other than approve and reject. The school admin is read-only in the Finance API (owner's decision): no creating or paying expenses, closing periods or changing settings here.
- Changing Finance's backend. It belongs to Sai. If Oversight needs something Finance doesn't offer, ask Sai rather than adding it in Admin.

## Anti-goals (a failure even if it "works")

- Seeing another school's Finance data.
- Rejecting without a reason, or approving something the admin didn't see the facts of.
- Re-implementing Finance rules in Admin, such as deciding what's over budget or who may approve. Finance decides; Admin shows what Finance returns.
- Breaking, or hiding items, when Finance adds a new approval type.
- English-only screens, or screens that break on phones.

## What Finance offers today (on `main`, under `/api/finance/`)

- **`GET approvals/`** returns everything waiting in the school, newest first. Each row:
  - `kind`: today `expense`, `budget`, `reconciliation`, `journal` or `settings`
  - `id`, `page`, `title {en, my}`, `subject {en, my}`, `amount` (may be null), `at`
  - `needs`: `"admin"` or `"manager"`
  - `by {en, my}`, `can_decide`
- **`POST approvals/<kind>/<id>/approve/`** or **`/reject/`** with `{ "note": "..." }`. Rejecting needs a note. Finance blocks deciding your own request and re-checks the budget at decision time.
- **`GET dashboard/`** returns `today`, `spent` (this month), `money` (the total), `accounts [{en, my, kind, balance}]`, `trend` (6 months), `to_pay`, `over_budget [...]` and `budget {planned, used} | null`.
- **`GET reports/<name>/?start=&end=`**, where `name` is `income`, `cash-flow`, `trial-balance` or `budget`. It returns `{title {en,my}, columns [{key, en, my, type}], rows, totals}`. Adding `&file=xlsx&lang=en|my` returns an Excel file.
- **Read endpoints** for the request types (expenses, budgets, reconciliations, journals, settings) and the permission-checked evidence download, **`GET files/expense/<id>/`**.
- **Errors** look like `{ "message": {en, my}, "fields": {name: {en, my}} }`. Show `message` in the current language.
- A school admin may read all of this and use the two approval endpoints. Every other Finance write answers 403.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. The Admin page calls Finance's existing API directly** | No new backend. One source of truth for the rules. New approval types show up by themselves. The Admin frontend depends on Finance's response shapes, which are documented above. | **Chosen** |
| B. An Admin backend endpoint that collects and passes on Finance data | One more layer that copies Finance's contract and ties the apps together, for no gain now. | Rejected |
| C. Let school admins open chosen Finance portal pages | Contradicts the owner's decision that school admins don't open `/finance`. | Rejected |

**Timing (owner's pick):** build now around what exists, and add the fee, collection, refund and payroll views as Finance PR 2 and PR 3 land. The alternative was waiting for fees so that Oversight covered them from day one.

## Decided

- Approach A. The page lives in the Admin portal. Only approve and reject write anything.
- Tabs: Approvals (default), Money, Reports. "Needs you" means `needs == "admin"`. A reason is required to reject.
- The dashboard card shows the count of waiting approvals and links to the Approvals tab.
- Bilingual, 390 px, shared components (DataTable, Modal, FormInput, StatusBadge/ToneBadge, StatCard, EmptyState, Loading).

## Calls made after the builder check (controller's, for the owner to check)

- **When Finance isn't set up for the school.**
  - `GET approvals/` answers 400 "Approve the finance settings first." when the school has no approved, in-force Finance settings (`ledger.settings_for`). Today only `seed_finance` sets a school up; the E2E Test School, for example, has no Finance.
  - Oversight shows a calm **"Finance isn't set up for this school yet"** state on every tab, and the dashboard card shows no number. It never shows an error there.
  - The e2e runs in the demo school, which `seed_finance` sets up.
  - **Finance gap, for Sai, not this slice:** a school that isn't seeded can never approve its first settings, because deciding also needs approved settings. Raise it with the Finance owner.
- **Build on Admin's own shared components and next-intl.** Don't import Sai's Finance UI kit, `lib/finance/i18n` or `lib/finance/api.ts`. Admin talks to Finance only through its HTTP API, using a small typed Admin service, `services/finance-oversight.ts`, that reads Finance's `{message, fields}` error shape. This avoids depending on another owner's internal frontend code and a different design system and translation setup. The API is the contract.
- **Approval types the page doesn't know yet (owner's decision: decidable).** For a `kind` with no detail view, the dialog shows the facts from the list row (the API's `title`, `subject`, amount, who asked and when) and a note, "More details for this type come in a later update". **Approve and Reject still work.** New Finance types (refunds, discounts, fee structures, payroll) can be decided the day Finance ships them. Detail views for them are added later.
- **The dashboard card's number:** every waiting item the admin can decide (`can_decide`), with a second line "M need you" for `needs == "admin"`. Finance returns at most 50 items per type, so if any type returns 50 the number shows as "50+". No count endpoint is needed.

## Left to the builder

- **The facts shown per request type** in the detail view, taken from Finance's read endpoints (for example an expense's category, date, supplier, amount and evidence; a budget's period and lines).
- **Layout details**, including whether Money also shows the 6-month trend. Finance already uses `recharts`; keep it simple unless it clearly helps.
- **How the dashboard card gets its number.** Count the approvals list on the frontend, so no Admin backend change is needed.
- **The e2e approach.** The E2E Test School has no Finance set up, so the flow will likely sign in as the demo Finance manager to submit its own item, then as the demo admin to approve it, cleaning up as far as Finance allows. Finance's own e2e already changes the demo Finance data.
- **Tests:** Vitest for helpers (formatting, the kind-label fallback), the approve/reject dialog and the tabs; one e2e for the approval flow plus a 390 px check.
