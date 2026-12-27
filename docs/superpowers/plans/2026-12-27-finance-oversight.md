# Admin Slice 4 (Finance Oversight) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the school admin one page, `/admin/finance`, to approve or reject what Finance has waiting, see where the money is, and read the Finance reports. Add a dashboard card with the number of approvals waiting.

**Architecture:**
- Frontend only. The Admin page calls Finance's existing HTTP API (`/api/finance/...`) through one small typed Admin service, `services/finance-oversight.ts`. This is Approach A in the spec.
- Pure helpers (formatting, error reading, counting, the report table) live in `lib/finance-oversight.ts` and carry the unit tests.
- One foundation task builds the types, helpers, service, **every** string and the page shell with three stub tabs. Then three tasks run in parallel, each in its own worktree and owning its own files. One integration task adds the e2e test.

**Tech Stack:** Next.js 16.5.3 App Router, TanStack Query 5, React Hook Form + Zod 4, next-intl, shadcn `Tabs`, the shared Admin components. Tests: Vitest (jsdom) and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-finance-oversight-design.md` (binding, including "Calls made after the builder check").

**Revision: pre-flight fixes (2026-12-27).** Applied `.superpowers/sdd/2026-12-27-finance-oversight/preflight-review.md`:
- I1: a shared URL-following `next/navigation` test mock (Task 1), used by every test that changes the URL
- I2: per-path fetch fixtures in the shell tests; Task 5 owns any later fix to them
- I3: a synchronous double-press guard on Approve and Reject
- minors: explicit `git add` and co-author lines; Finance's 403 is JSON; `amount` may be null for several kinds; `yangonToday()`; the card shows loading on a 401; both StatCard lines in the team guide; e2e strictness; tab narrowing; total rows in cell renderers; the journal fixture title; the PR note on leftover E2E budgets

The task graph and scope didn't change.

## Controller rulings (2026-12-27, binding)

These supersede the spec's wording where they differ:
- **Capped card number:** when any type reaches Finance's 50-row cap, the dashboard card shows `"{total}+"` (for example "57+"), not the literal "50+" in the spec's "Calls made" section.
- **Money label:** "Budget in force today" replaces the spec's "this year's budget". Finance returns the annual budget that covers today, otherwise the term budget (`reports.py`).

## Dependency graph

```
Task 1  foundation: types, helpers, service, all strings, page shell + stub tabs
   │
   ├──► Task 2  Approvals tab, decision dialog, per-kind details      ┐
   ├──► Task 3  Money tab and Reports tab                              ├──► Task 5  integration + e2e
   └──► Task 4  dashboard card, StatCard note, nav "built", foundation e2e count ┘
```

Tasks 2, 3 and 4 start together from the merged Task 1 commit. They share no files.

## Global Constraints

The project rules in `docs/team-guide.md` (all of it) and `docs/i18n.md` bind every task.

**Scope (owner's decisions)**
- No Finance backend changes. No Admin backend changes. If a task finds one unavoidable, it stops and reports to the controller.
- No imports from Sai's Finance frontend: nothing from `components/finance/**`, `lib/finance/**` or `app/finance/**`. Admin talks to Finance only through `/api/finance/...`.
- Only approve and reject write anything. Admin never re-implements a Finance rule (over budget, who may approve). It shows what Finance returns: `needs`, `can_decide`, `over_budget`, `status`.

**Git and parallel work**
- The controller commits this plan on `dev/admin` (on top of `398dddd`) first.
- **Task 1:** branch `admin/fo-foundation` from that commit, in its own worktree. The controller merges it into `dev/admin` after review.
- **Tasks 2, 3, 4:** each branches from the merged Task 1 commit on `dev/admin`, in its own worktree: `admin/fo-approvals`, `admin/fo-money-reports`, `admin/fo-dashboard`. The controller merges each back with `git merge --no-ff` after its review.
- **Task 5** runs on `dev/admin` after all three merges.
- **File ownership.** A parallel task edits only the files in its own **Files** block. Tasks 2–4 don't edit `messages/*.json`. If a string is truly missing, add it in both files under that task's own key group (Task 2: `approvals`, `decision`, `details`; Task 3: `money`, `reports`; Task 4: `admin.dashboard.financeCard`), and say so in the report.
- **Worktree setup:** run `npm ci` in `frontend/` once, and copy the repo-root `.env` into the worktree root (gitignored, never commit it). `next.config.ts` throws without `BACKEND_URL`, so `npm run build` needs it.
- Commit messages: `admin: <what changed>`, then a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Every commit step lists its `git add` paths; never `git add -A` or a whole folder.

**Finance API facts (read from the code on `main`)**
- Errors: `{"message": {"en", "my"}, "fields": {"<name>": {"en", "my"}}}`. Show `message` in the UI language. Finance's handler answers every error this way, including 401, 403 (a CSRF failure too, since DRF raises `PermissionDenied`) and 404. Fall back to `genericError` only for a body without a bilingual `message` (a proxy error page, say).
- Money: detail endpoints (DRF serializers) send decimals as **strings** (`"500000.00"`). `approvals/`, `dashboard/` and `reports/` build plain responses, so they send **numbers**. Type money as `string | number`.
- `approvals/` returns at most **50 rows per kind**, newest first. Budgets, reconciliations, journals and settings have no `amount` field, so their rows have `amount: null`. The Amount column and the row facts show "—" for any null amount.
- **"Not set up" detection (planner's call).** `GET approvals/` takes no input. Its only 400 comes from `ledger.settings_for` ("Approve the finance settings first."). So **any 400 from `GET approvals/` means "not set up"**; the message text isn't matched, so a reworded message still works. `GET dashboard/` and `GET reports/<name>/` don't call `settings_for`: for an unset school they answer **200 with empty data**. So the page shell and the dashboard card both gate on the approvals query. Money and Reports open only when it succeeded.
- A school admin may read every endpoint used here (`read_roles` include `admin`) and `GET files/expense/<id>/`.

**Frontend**
- Colours only from `styles/theme.css` variables. Buttons 40 px. Cards `rounded-(--card-radius)`, 24 px padding. Body 14 px.
- All visible text in `messages/en.json` **and** `messages/my.json`. Burmese is Myanmar Unicode, in the `-ပါသည်` / `-ပါ` register. New terms go in the `docs/i18n.md` glossary and its "Please check" list. The em dash `—` for "no value" is punctuation, not text.
- Pick Finance's bilingual values with `pickLang` (Task 1): the UI language's value when it isn't blank, otherwise English.
- 390 px: no page-level horizontal scroll. Tables and the tab list scroll inside their own boxes.
- Reuse `DataTable`, `Modal` (never raw `Dialog`), `FormInput`, `ToneBadge`, `StatCard`, `EmptyState`, `Loading`, `useUrlFilters` (page in `<Suspense>`). Native `<select>` and `<textarea>` styled like `AllocationTab`'s select and `components/ui/input.tsx`, with a `Label`.
- `apiFetch` for every call. A 401 is handled globally (`app/providers.tsx`); show nothing extra. A 403 is the page's to show.

**Checks**
- Per task: `cd frontend && npm test && npx tsc --noEmit && npm run lint`. Tasks 1 and 5 also run `npm run build`.
- **URL in tests (pre-flight I1).** The existing admin tests mock `useSearchParams` with a fixed string, so a component never re-renders after `useUrlFilters` writes with `replaceState`. Every finance test file mocks `next/navigation` with Task 1's `createNavigationMock` and sets the starting URL with `setTestUrl`. A click that changes a filter then really re-renders, so tests assert the new rows or the new fetch, not just the `replaceState` call. This is the one way used in all finance tests.
- `app/admin/users/CreateUserModal.test.tsx` can time out under heavy CPU load. If only it fails, rerun it alone (`npx vitest run app/admin/users/CreateUserModal.test.tsx`) before concluding anything.

**Servers and e2e (Task 5 only)**
- Ports 3000 and 8000 belong to another project. Never use or stop them. ZeeQwat e2e runs on **3100/8100**: Django with `FRONTEND_URL=http://localhost:3100`, Next with `BACKEND_URL=http://localhost:8100`, a Playwright config with `baseURL: "http://localhost:3100"`, against a **fresh database** seeded with `seed_finance` (which runs `seed_demo` first).
- Stop only the servers Task 5 started, by PID.
- E2E is lockout-safe (successful sign-ins only), independent of test order, and safe to rerun (names carry `RUN = Date.now().toString().slice(-6)`).
- It changes demo Finance data, as `finance.spec.ts` does. Finance has no delete for budgets, so decided E2E budgets stay.

## Review Focus

1. **The item was decided by someone else after the list loaded** (another admin, a second tab). Expected: Finance's message "This was already decided." in the UI language, the list refreshes, nothing crashes. Test: Task 2 `shows Finance's message in the current language and refreshes when the decision fails`.
2. **Approve or Reject pressed twice quickly.** Expected: one POST. A disabled button alone isn't enough, because the pending state reaches the DOM a render later; a synchronous `useRef` flag guards it. Test: Task 2 `sends one request when Approve is pressed twice` (both clicks inside one `act`).
3. **A new approval type ships in Finance before Admin knows it** (e.g. `refund`). Expected: listed with the API's title, offered in the type filter, decidable from the row facts with the "later update" note. Tests: Task 1 `kindOptions` / `kindLabel` asserts; Task 2 `filters by type, including a type the page doesn't know` and `lets the admin decide a type it doesn't know, from the row's facts`.
4. **A school with no approved Finance settings** (the E2E Test School). Expected: a calm "not set up" state on every tab and on the dashboard card; no `role="alert"`. Tests: Task 1 `financeSetupState` asserts and `shows the not-set-up state on every tab for a school without Finance`; Task 4 `shows no number for a school without Finance`; Task 5 `a school without Finance sees a calm state`.
5. **Approving before the facts are on screen** (details still loading, or failed). Expected: Approve stays disabled until the details load; Reject still works. Test: Task 2 `keeps Approve disabled until the details load`.

## File Structure

```
frontend/test/url-navigation-mock.ts          next/navigation mock that follows replaceState (Task 1)
frontend/types/finance-oversight.ts           Finance response shapes used by Admin (Task 1)
frontend/lib/finance-oversight.ts             pure helpers, constants, Zod schemas, URL filter reader (Task 1)
frontend/lib/finance-oversight.test.ts        (Task 1)
frontend/services/finance-oversight.ts        query and mutation hooks (Task 1)
frontend/app/admin/finance/page.tsx           shell: header, tabs in the URL, setup gate (Task 1)
frontend/app/admin/finance/page.test.tsx      (Task 1)
frontend/app/admin/finance/ApprovalsTab.tsx   stub in Task 1, built in Task 2
frontend/app/admin/finance/DecisionModal.tsx  row facts, details, approve / reject (Task 2)
frontend/app/admin/finance/ApprovalDetails.tsx  one small view per known kind (Task 2)
frontend/app/admin/finance/MoneyTab.tsx       stub in Task 1, built in Task 3
frontend/app/admin/finance/ReportsTab.tsx     stub in Task 1, built in Task 3
frontend/app/admin/FinanceApprovalsCard.tsx   dashboard card (Task 4)
frontend/components/StatCard.tsx              + string value, + note (Task 4)
frontend/e2e/finance-oversight.spec.ts        (Task 5)
```

---

### Task 1: Foundation: types, helpers, service, all strings, page shell

**Files:**
- Create: `frontend/test/url-navigation-mock.ts`, `frontend/types/finance-oversight.ts`, `frontend/lib/finance-oversight.ts`, `frontend/services/finance-oversight.ts`, `frontend/app/admin/finance/page.tsx`, `frontend/app/admin/finance/{ApprovalsTab,MoneyTab,ReportsTab}.tsx` (stubs)
- Modify: `frontend/messages/en.json`, `frontend/messages/my.json`, `docs/i18n.md`
- Test: `frontend/lib/finance-oversight.test.ts`, `frontend/app/admin/finance/page.test.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `ApiError`, `ensureCsrf`, `getCookie` (`lib/api.ts`); `useUrlFilters` (`hooks/use-url-filters.ts`); `type Locale` from `i18n/request.ts` (type-only import); `EmptyState`, `Loading`, shadcn `Tabs`.
- Produces, `test/url-navigation-mock.ts` (pre-flight I1; every finance test file uses it). It isn't a test file, so Vitest doesn't run it on its own:

```ts
// A next/navigation mock whose useSearchParams follows window.history.replaceState,
// so components using useUrlFilters re-render after a filter change, as in the browser.
import { useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const original = window.history.replaceState.bind(window.history);
window.history.replaceState = (...args: Parameters<History["replaceState"]>) => {
  original(...args);
  listeners.forEach((notify) => notify());
};

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** Use as: vi.mock("next/navigation", async () => (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/finance")); */
export function createNavigationMock(pathname: string) {
  return {
    useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
    usePathname: () => pathname,
    useSearchParams: () => {
      const search = useSyncExternalStore(subscribe, () => window.location.search);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
}

/** Sets the URL before (or between) renders, e.g. setTestUrl("/admin/finance", "?tab=reports"). Call inside act() once rendered. */
export function setTestUrl(pathname: string, search = ""): void {
  window.history.replaceState(null, "", `${pathname}${search}`);
}
```

  Each finance test file calls `setTestUrl("/admin/finance")` in `beforeEach`, so no URL leaks from one test into the next.
- Produces, `types/finance-oversight.ts`:
  - `Bilingual = { en: string; my: string }`; `Money = string | number`; `FinanceRef = { id: number; en: string; my: string; code?: string }`
  - `ApprovalRow { kind: string; id: number; page: string; title: Bilingual; subject: Bilingual; amount: Money | null; at: string; needs: "admin" | "manager"; by: Bilingual | null; can_decide: boolean }`
  - `Decision = "approve" | "reject"`; `DecisionResult { id: number; status: string }`
  - `FinanceDashboard { today: string; spent: Money | null; money: Money; accounts: { en: string; my: string; kind: string; balance: Money }[]; trend: { month: string; income: Money; spent: Money }[]; to_pay: number; over_budget: { budget: Bilingual; category: FinanceRef; over: Money }[]; budget: { planned: Money; used: Money } | null }`
  - `ReportName = "income" | "cash-flow" | "trial-balance" | "budget"`; `ReportColumn { key: string; en: string; my: string; type: "money" | "text" | "name" }`; `ReportCell = string | number | Bilingual | null`; `FinanceReport { title: Bilingual; columns: ReportColumn[]; rows: Record<string, ReportCell>[]; totals: Record<string, Money>; summary?: Bilingual & { amount: Money } }`
  - `ApprovalInfo { kind: string; by: Bilingual | null; at: string; decided_by: Bilingual | null; decided_at: string | null; note: string; own: boolean; needs: "admin" | "manager" | null; can_decide: boolean }`; every detail below also has `id: number; created_at: string; status: string; approval: ApprovalInfo`
  - `ExpenseDetail { number: string; kind: string; category: FinanceRef; supplier: FinanceRef | null; date: string; description: string; amount: Money; evidence: boolean; event_budget: FinanceRef | null; over_budget: boolean }`
  - `BudgetDetail { name_en: string; name_my: string; kind: string; start: string; end: string; revises: FinanceRef | null; lines: { id: number; category: FinanceRef; amount: Money }[] }`
  - `ReconciliationDetail { account: FinanceRef; date: string; counted: Money; expected: Money; difference: Money; note: string }`
  - `JournalDetail { number: string; date: string; memo: string; lines: { id: number; account: FinanceRef; debit: Money; credit: Money }[] }`
  - `SettingsDetail { effective_from: string; rounding: number; invoice_prefix: string; receipt_prefix: string; expense_limit: Money; refund_limit: Money; discount_amount_limit: Money; discount_percent_limit: Money }`
  - `ApprovalDetailMap { expense: ExpenseDetail; budget: BudgetDetail; reconciliation: ReconciliationDetail; journal: JournalDetail; settings: SettingsDetail }`
- Produces, `lib/finance-oversight.ts`:
  - `FINANCE_LIST_CAP = 50`; `REPORT_NAMES: readonly ReportName[] = ["income", "cash-flow", "trial-balance", "budget"]`; `REPORT_LABEL_KEYS: Record<ReportName, "income" | "cashFlow" | "trialBalance" | "budget">`
  - `DETAIL_PATHS = { expense: "expenses", budget: "budgets", reconciliation: "reconciliations", journal: "journals", settings: "settings" } as const`; `type KnownKind = keyof typeof DETAIL_PATHS`
  - `isKnownKind(kind: string): kind is KnownKind` (own keys only, `Object.hasOwn`)
  - `detailPath(kind: KnownKind, id: number): string` → `/api/finance/<path>/<id>/`
  - `evidenceUrl(expenseId: number): string` → `/api/finance/files/expense/<id>/`
  - `asLocale(locale: string): Locale` (`"my"` stays, anything else is `"en"`)
  - `pickLang(value: Bilingual | null | undefined, locale: Locale): string`
  - `kindLabel(row: Pick<ApprovalRow, "kind" | "title">, locale: Locale): string`: `pickLang(title)`, else the raw `kind`
  - `kindOptions(rows: ApprovalRow[], locale: Locale): { value: string; label: string }[]`: each kind once, in first-seen order
  - `countWaiting(rows: ApprovalRow[]): { total: number; needYou: number; capped: boolean }`: `total` = rows with `can_decide`; `needYou` = those with `needs === "admin"`; `capped` = some kind has ≥ `FINANCE_LIST_CAP` rows
  - `formatAmount(value: Money | null | undefined, locale: Locale): string`: `Intl.NumberFormat(locale, { maximumFractionDigits: 2 })`; `"—"` for null, undefined, `""` or NaN
  - `formatDay(day: string, locale: Locale): string`: `dateStyle: "medium"`, parsed as `${day}T00:00:00Z` and formatted with `timeZone: "UTC"` so the day never shifts
  - `formatDateTime(iso: string, locale: Locale): string`: `dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon"`
  - `financeErrorMessage(err: unknown, locale: Locale): string | null`: `pickLang(data.message)` of an `ApiError` whose body has a bilingual `message`, else null
  - `financeFieldError(err: unknown, field: string, locale: Locale): string | null`
  - `type FinanceSetup = "loading" | "ready" | "not-set-up" | "forbidden" | "signed-out" | "error"`; `financeSetupState(query: { data: unknown; error: unknown }): FinanceSetup`: data present → `ready` (a failed refresh keeps the list); `ApiError` 400 → `not-set-up`, 401 → `signed-out`, 403 → `forbidden`; other error → `error`; else `loading`. Comment: only for `GET approvals/` (see Global Constraints).
  - `yangonToday(now: Date = new Date()): string`: `new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(now)`, i.e. `YYYY-MM-DD` in Finance's time zone (Django's `TIME_ZONE`), not the browser's
  - `defaultReportRange(today: string): { start: string; end: string }`: first of today's month → today
  - `FINANCE_TABS = ["approvals", "money", "reports"] as const`; `isFinanceTab(value: string): value is (typeof FINANCE_TABS)[number]` (the shell narrows Radix's `string` with it, as `academics/page.tsx` does with `isTab`)
  - `reportPath(name: ReportName, start: string, end: string): string` → `/api/finance/reports/<name>/?start=<start>&end=<end>`
  - `reportFileUrl(name: ReportName, start: string, end: string, locale: Locale): string` → `reportPath(...) + "&file=xlsx&lang=<locale>"`
  - `ReportTable { headers: { key: string; label: string; numeric: boolean }[]; rows: { key: string; cells: string[]; isTotal: boolean }[]; summary: { label: string; amount: string } | null }`; `buildReportTable(report: FinanceReport, locale: Locale, totalLabel: string): ReportTable`. Money cells through `formatAmount`, null money → `""`; name cells through `pickLang`; text cells as strings. A total row (key `"total"`, first cell `totalLabel`, money columns from `totals`, others `""`) is added when there are rows and `totals` isn't empty.
  - `type FinanceFilters = { tab: "" | "money" | "reports"; kind: string; report: "" | Exclude<ReportName, "income">; start: string; end: string; page: number }`; `readFinanceFilters(params: URLSearchParams): FinanceFilters`. Defaults (`approvals`, `income`) stay out of the URL. `kind` must match `/^[a-z][a-z0-9_-]*$/`; dates must be `YYYY-MM-DD`; anything else becomes `""`. **Every tab uses this one reader** with `useUrlFilters`, so no tab drops another tab's keys.
  - `approveSchema = z.object({ note: z.string().trim().max(250, "tooLong") })`; `rejectSchema = z.object({ note: z.string().trim().min(1, "reasonRequired").max(250, "tooLong") })` (Finance's `NoteInput` allows 250). Messages are keys under `admin.financeOversight.errors`.
- Produces, `services/finance-oversight.ts`:
  - `FINANCE_OVERSIGHT_KEY = ["finance-oversight"] as const`
  - `useFinanceApprovals()`: `["finance-oversight", "approvals"]`, GET `/api/finance/approvals/` → `ApprovalRow[]`. The page shell, the Approvals tab and the dashboard card share this one query.
  - `useFinanceDashboard()`: `["finance-oversight", "dashboard"]`, GET `/api/finance/dashboard/` → `FinanceDashboard`
  - `useFinanceReport(params: { name: ReportName; start: string; end: string }, enabled: boolean)`: key `[..., "report", name, start, end]`, GET `reportPath(...)`, `placeholderData: keepPreviousData`
  - `useApprovalDetail(kind: string, id: number, enabled: boolean)`: key `[..., "detail", kind, id]`, GET `detailPath(kind, id)` → `ApprovalDetailMap[KnownKind]`. It runs only when `enabled && isKnownKind(kind)`, so the dialog can call it for every row (hooks can't be conditional) and an unknown kind makes no request. The result is a union; `ApprovalDetails` casts it per `case` (expected, one cast per kind).
  - `useDecideApproval()`: mutation `{ kind: string; id: number; decision: Decision; note: string }` → POST `/api/finance/approvals/<encodeURIComponent(kind)>/<id>/<decision>/` with body `{ note }` → `DecisionResult`. Calls `ensureCsrf()` first when there's no `csrftoken` cookie (as `services/academics.ts` does). `onSettled` (success **and** error) invalidates `FINANCE_OVERSIGHT_KEY`, so the list, the card, Money and Reports all refresh, and a stale list refreshes after "already decided".
- Produces, the page shell `app/admin/finance/page.tsx`:
  - `export default function FinanceOversightPage()`: `<Suspense fallback={<Loading />}>` around the content.
  - Header: `nav.finance` as the h1, `admin.financeOversight.subtitle` below.
  - Tabs `approvals | money | reports` from `filters.tab` (default `approvals`), the tab list scrolling in its own box, exactly like `app/admin/academics/page.tsx`. Changing tab: `if (isFinanceTab(value)) setFilters({ tab: value === "approvals" ? "" : value })`.
  - `const setup = financeSetupState(useFinanceApprovals())`. Each `TabsContent` renders: `ready` → its tab component; `not-set-up` → `EmptyState` (icon `Wallet`, `notSetUp.title`, `notSetUp.description`, `role="status"`); `loading` and `signed-out` → `Loading`. `forbidden` and `error` replace the tabs, like the academics page (error has a Retry button).
  - Stubs: `export function ApprovalsTab()`, `export function MoneyTab()`, `export function ReportsTab()`, each `return null` with a comment naming the task that builds it. No props.
- Produces, strings (en + my), all of them now. Keys under `admin.financeOversight.` unless the key starts with `admin.dashboard.`:

  | Key | English | Burmese |
  |---|---|---|
  | `subtitle` | Approve what's waiting, see where the money is and read the Finance reports. | စောင့်ဆိုင်းနေသော တောင်းဆိုချက်များကို ဆုံးဖြတ်ပြီး ငွေကြေးအခြေအနေနှင့် ငွေစာရင်း အစီရင်ခံစာများကို ကြည့်ရှုပါ။ |
  | `tabs.label` | Finance oversight | ငွေစာရင်း ကြီးကြပ်မှု |
  | `tabs.approvals` | Approvals | ခွင့်ပြုချက်များ |
  | `tabs.money` | Money | ငွေကြေး |
  | `tabs.reports` | Reports | အစီရင်ခံစာများ |
  | `notSetUp.title` | Finance isn't set up for this school yet | ဤကျောင်းအတွက် ငွေစာရင်းကို မသတ်မှတ်ရသေးပါ |
  | `notSetUp.description` | Approvals, money and reports appear here once Finance is set up for your school. | ကျောင်းအတွက် ငွေစာရင်းကို သတ်မှတ်ပြီးနောက် ခွင့်ပြုချက်များ၊ ငွေကြေးနှင့် အစီရင်ခံစာများကို ဤနေရာတွင် မြင်ရပါမည်။ |
  | `forbidden.title` | You don't have access to Finance oversight | ငွေစာရင်း ကြီးကြပ်မှုကို ကြည့်ရှုခွင့် မရှိပါ |
  | `forbidden.description` | Only school admins can see this page. | ကျောင်းစီမံခန့်ခွဲသူများသာ ဤစာမျက်နှာကို ကြည့်ရှုနိုင်ပါသည်။ |
  | `loadError.title` | We couldn't load Finance | ငွေစာရင်း အချက်အလက်များကို ဖွင့်၍ မရပါ |
  | `loadError.description` | Check your connection and try again. | အင်တာနက် ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။ |
  | `amountKs` | {amount} Ks | {amount} ကျပ် |
  | `genericError` | Something went wrong. Try again. | တစ်ခုခု မှားယွင်းသွားပါသည်။ ထပ်မံကြိုးစားပါ။ |
  | `errors.reasonRequired` | Write the reason for rejecting. | ပယ်ချရသည့် အကြောင်းရင်းကို ရေးပါ။ |
  | `errors.tooLong` | Use 250 characters or fewer. | စာလုံး ၂၅၀ ထက် မပိုစေရပါ။ |
  | `approvals.typeFilter` | Type | အမျိုးအစား |
  | `approvals.allTypes` | All types | အမျိုးအစား အားလုံး |
  | `approvals.requestLabel` | {type} · {subject} | {type} · {subject} |
  | `approvals.caption` | Requests waiting for a decision, newest first | ဆုံးဖြတ်ချက် စောင့်နေသော တောင်းဆိုချက်များ (နောက်ဆုံးတင်ထားသည်က အပေါ်ဆုံး) |
  | `approvals.columns.request` | Request | တောင်းဆိုချက် |
  | `approvals.columns.amount` | Amount (Ks) | ပမာဏ (ကျပ်) |
  | `approvals.columns.by` | Asked by | တောင်းဆိုသူ |
  | `approvals.columns.at` | Sent | တင်သည့်အချိန် |
  | `approvals.needsYou` | Needs you | သင် ဆုံးဖြတ်ရန် |
  | `approvals.empty.title` | Nothing is waiting for a decision | ဆုံးဖြတ်ရန် စောင့်နေသော တောင်းဆိုချက် မရှိပါ |
  | `approvals.empty.description` | New requests from the Finance office appear here. | ငွေစာရင်းဌာနမှ တောင်းဆိုချက်အသစ်များကို ဤနေရာတွင် မြင်ရပါမည်။ |
  | `approvals.emptyFiltered` | Nothing of this type is waiting. | ဤအမျိုးအစားဖြင့် စောင့်နေသော တောင်းဆိုချက် မရှိပါ။ |
  | `approvals.showAll` | Show all types | အမျိုးအစား အားလုံး ပြမည် |
  | `approvals.capped` | Finance shows the newest 50 of each type. Decide some to see the rest. | အမျိုးအစားတစ်ခုစီအတွက် နောက်ဆုံး ၅၀ ခုကိုသာ ပြပါသည်။ ကျန်သည်များကို မြင်ရန် အချို့ကို အရင် ဆုံးဖြတ်ပါ။ |
  | `approvals.approved` | Approved: {item}. | ခွင့်ပြုပြီးပါပြီ- {item}။ |
  | `approvals.rejected` | Rejected: {item}. | ပယ်ချပြီးပါပြီ- {item}။ |
  | `decision.facts.type` | Type | အမျိုးအစား |
  | `decision.facts.what` | What | အကြောင်းအရာ |
  | `decision.facts.amount` | Amount | ပမာဏ |
  | `decision.facts.by` | Asked by | တောင်းဆိုသူ |
  | `decision.facts.at` | Sent on | တင်သည့်အချိန် |
  | `decision.laterUpdate` | More details for this type come in a later update. | ဤအမျိုးအစားအတွက် အသေးစိတ် အချက်အလက်များကို နောက်ထပ် အဆင့်မြှင့်တင်မှုတွင် ထည့်ပေးပါမည်။ |
  | `decision.detailError` | We couldn't load the details. Try again before approving. | အသေးစိတ်ကို ဖွင့်၍ မရပါ။ ခွင့်မပြုမီ ထပ်မံကြိုးစားပါ။ |
  | `decision.alreadyDecided` | This request was already decided. | ဤတောင်းဆိုချက်ကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။ |
  | `decision.cannotDecide` | You can't decide this request. Another approver has to. | ဤတောင်းဆိုချက်ကို သင် ဆုံးဖြတ်၍ မရပါ။ အခြားခွင့်ပြုသူတစ်ဦးက ဆုံးဖြတ်ရပါမည်။ |
  | `decision.note` | Note | မှတ်ချက် |
  | `decision.approve` | Approve | ခွင့်ပြုမည် |
  | `decision.reject` | Reject | ပယ်ချမည် |
  | `decision.rejectTitle` | Reject {item} | {item} ကို ပယ်ချမည် |
  | `decision.reason` | Reason for rejecting | ပယ်ချရသည့် အကြောင်းရင်း |
  | `decision.reasonHint` | The Finance office sees this reason. | ဤအကြောင်းရင်းကို ငွေစာရင်းဌာနက မြင်ရပါမည်။ |
  | `decision.confirmReject` | Reject request | တောင်းဆိုချက်ကို ပယ်ချမည် |
  | `decision.back` | Back | နောက်သို့ |
  | `decision.sending` | Sending… | ပို့နေသည်… |
  | `details.number` | Number | အမှတ် |
  | `details.kind` | Kind | အမျိုးအစား |
  | `details.expenseKinds.purchase` | Purchase | ဝယ်ယူမှု |
  | `details.expenseKinds.expense` | Expense | စရိတ် |
  | `details.expenseKinds.petty_cash` | Petty cash | အသေးသုံးငွေ |
  | `details.category` | Category | ခေါင်းစဉ် |
  | `details.supplier` | Shop or supplier | ဆိုင်/ပေးသွင်းသူ |
  | `details.date` | Date | ရက်စွဲ |
  | `details.description` | What it is for | အကြောင်းအရာ |
  | `details.eventBudget` | Event budget | ပွဲဘတ်ဂျက် |
  | `details.overBudget` | More than the budget | ဘတ်ဂျက်ထက် ပိုနေ |
  | `details.receipt` | Open the receipt or bill | ပြေစာ သို့မဟုတ် ဘောက်ချာကို ဖွင့်မည် |
  | `details.name` | Name | အမည် |
  | `details.budgetKinds.annual` | Whole year | တစ်နှစ်စာ |
  | `details.budgetKinds.term` | One term | စာသင်ကာလ |
  | `details.budgetKinds.event` | Event | ပွဲ |
  | `details.dates` | Dates | ကာလ |
  | `details.dateRange` | {start} – {end} | {start} – {end} |
  | `details.revises` | Replaces | အစားထိုးမည့် ဘတ်ဂျက် |
  | `details.lines` | Budget lines | ဘတ်ဂျက် ခေါင်းစဉ်များ |
  | `details.planned` | Planned (Ks) | လျာထားငွေ (ကျပ်) |
  | `details.totalPlanned` | Total planned | စုစုပေါင်း လျာထားငွေ |
  | `details.moneyAccount` | Cash or bank account | ငွေစာရင်း |
  | `details.counted` | Counted | ရေတွက်ရငွေ |
  | `details.expected` | Expected | ရှိသင့်ငွေ |
  | `details.difference` | Difference | ကွာခြားငွေ |
  | `details.note` | Note | မှတ်ချက် |
  | `details.memo` | What happened | အကြောင်းအရာ |
  | `details.ledgerAccount` | Account | စာရင်းခေါင်းစဉ် |
  | `details.debit` | Debit (Ks) | ဒက်ဘစ် (ကျပ်) |
  | `details.credit` | Credit (Ks) | ခရက်ဒစ် (ကျပ်) |
  | `details.effectiveFrom` | In force from | စတင်အသက်ဝင်မည့်ရက် |
  | `details.expenseLimit` | Expense limit | စရိတ် ကန့်သတ်ငွေ |
  | `details.refundLimit` | Refund limit | ငွေပြန်အမ်း ကန့်သတ်ငွေ |
  | `details.discountAmountLimit` | Discount limit (Ks) | လျှော့ငွေ ကန့်သတ်ချက် (ကျပ်) |
  | `details.discountPercentLimit` | Discount limit (%) | လျှော့ငွေ ကန့်သတ်ချက် (%) |
  | `details.rounding` | Round amounts to | ငွေပမာဏကို ပြည့်ကိန်းဖြတ်ရန် |
  | `details.invoicePrefix` | Invoice prefix | ငွေတောင်းခံလွှာ ရှေ့စာလုံး |
  | `details.receiptPrefix` | Receipt prefix | ပြေစာ ရှေ့စာလုံး |
  | `money.total` | Money in all accounts (Ks) | ငွေစာရင်းအားလုံးရှိ ငွေ (ကျပ်) |
  | `money.spent` | Spent this month (Ks) | ယခုလ သုံးငွေ (ကျပ်) |
  | `money.toPay` | Approved expenses still to pay | ခွင့်ပြုပြီး မပေးရသေးသော စရိတ်များ |
  | `money.asOf` | Figures for {date} | {date} နေ့အထိ ကိန်းဂဏန်းများ |
  | `money.accounts` | Balance by payment method | ငွေပေးချေနည်းအလိုက် လက်ကျန် |
  | `money.columns.account` | Payment method | ငွေပေးချေနည်း |
  | `money.columns.kind` | Kind | အမျိုးအစား |
  | `money.columns.balance` | Balance (Ks) | လက်ကျန် (ကျပ်) |
  | `money.kinds.cash` | Cash | ငွေသား |
  | `money.kinds.bank` | Bank | ဘဏ် |
  | `money.kinds.wallet` | Mobile wallet | မိုဘိုင်း ငွေပေးချေမှု |
  | `money.totalRow` | Total | စုစုပေါင်း |
  | `money.noAccounts` | No active payment methods. | အသုံးပြုနေသော ငွေပေးချေနည်း မရှိပါ။ |
  | `money.budget.title` | Budget in force today | ယနေ့ အသက်ဝင်နေသော ဘတ်ဂျက် |
  | `money.budget.used` | Used {used} of {planned} Ks ({percent}) | {planned} ကျပ်အနက် {used} ကျပ် သုံးပြီး ({percent}) |
  | `money.budget.hint` | Used means paid, plus approved and not paid yet. | သုံးပြီးငွေတွင် ပေးပြီးငွေနှင့် ခွင့်ပြုပြီး မပေးရသေးသောငွေ ပါဝင်ပါသည်။ |
  | `money.budget.none` | No approved budget covers today. | ယနေ့အတွက် ခွင့်ပြုပြီး ဘတ်ဂျက် မရှိပါ။ |
  | `money.over.title` | Budget lines that are over | ဘတ်ဂျက်ထက် ပိုသုံးထားသော ခေါင်းစဉ်များ |
  | `money.over.columns.budget` | Budget | ဘတ်ဂျက် |
  | `money.over.columns.category` | Category | ခေါင်းစဉ် |
  | `money.over.columns.over` | Over by (Ks) | ပိုသုံးငွေ (ကျပ်) |
  | `money.over.none` | No budget line is over. | ဘတ်ဂျက်ထက် ပိုသုံးထားသော ခေါင်းစဉ် မရှိပါ။ |
  | `reports.report` | Report | အစီရင်ခံစာ |
  | `reports.names.income` | Income and expense | ဝင်ငွေနှင့် စရိတ် |
  | `reports.names.cashFlow` | Cash flow | ငွေစီးဆင်းမှု |
  | `reports.names.trialBalance` | Trial balance | အစမ်းလက်ကျန်စာရင်း |
  | `reports.names.budget` | Budget and actual | ဘတ်ဂျက်နှင့် အမှန်သုံးငွေ |
  | `reports.start` | Start date | စတင်ရက် |
  | `reports.end` | End date | ကုန်ဆုံးရက် |
  | `reports.endBeforeStart` | The end date is before the start date. | ကုန်ဆုံးရက်က စတင်ရက်ထက် စောနေပါသည်။ |
  | `reports.trialBalanceHint` | The trial balance shows every account up to the end date. | အစမ်းလက်ကျန်စာရင်းတွင် ကုန်ဆုံးရက်အထိ ခေါင်းစဉ်အားလုံးကို ပြပါသည်။ |
  | `reports.download` | Download Excel | Excel ဖိုင် ဒေါင်းလုဒ်လုပ်မည် |
  | `reports.total` | Total | စုစုပေါင်း |
  | `reports.empty` | Nothing was recorded in these dates. | ဤကာလအတွင်း မှတ်တမ်း မရှိပါ။ |
  | `admin.dashboard.financeCard.label` | Finance approvals waiting | ဆုံးဖြတ်ရန် စောင့်နေသော ငွေစာရင်း ခွင့်ပြုချက်များ |
  | `admin.dashboard.financeCard.needYou` | {count, plural, one {# needs you} other {# need you}} | {count} ခု သင် ဆုံးဖြတ်ရန် လိုအပ်ပါသည် |
  | `admin.dashboard.financeCard.notSetUp` | Finance isn't set up yet | ငွေစာရင်းကို မသတ်မှတ်ရသေးပါ |
  | `admin.dashboard.financeCard.loadError` | Couldn't load approvals | ခွင့်ပြုချက်များကို ဖွင့်၍ မရပါ |

  The page title reuses `nav.finance`; Retry reuses `common.retry`; "(optional)" reuses `common.optional` through `FormInput`'s `optional`. The Burmese reuses Finance's own words where they exist (စရိတ်, ဘတ်ဂျက်, ခေါင်းစဉ်, ကျပ်, ပယ်ချမည်, စတင်ရက် / ကုန်ဆုံးရက်, the report titles).
- Produces, `docs/i18n.md`: a glossary block "Finance oversight (admin slice 4)" with Approvals ခွင့်ပြုချက်များ, Approve / Reject (buttons) ခွင့်ပြုမည် / ပယ်ချမည်, Needs you (badge) သင် ဆုံးဖြတ်ရန်, Finance oversight ငွေစာရင်း ကြီးကြပ်မှု, Expense စရိတ်, Budget ဘတ်ဂျက်, Category ခေါင်းစဉ်, Payment method ငွေပေးချေနည်း, Ks ကျပ်, Reason for rejecting ပယ်ချရသည့် အကြောင်းရင်း, Download Excel Excel ဖိုင် ဒေါင်းလုဒ်လုပ်မည်. Each also on "Please check", plus by key: `notSetUp.*`, `approvals.capped`, `decision.laterUpdate`, `decision.cannotDecide`, `money.budget.used` / `hint`, `money.kinds.wallet`, `details.rounding`, `financeCard.label` and `financeCard.needYou` (Burmese has no plural form, so it uses `{count}` once).

- [ ] **Step 1: Write the failing helper tests** in `lib/finance-oversight.test.ts`.

```ts
const row = (kind: string, over: Partial<ApprovalRow> = {}): ApprovalRow => ({
  kind, id: 1, page: "x", title: { en: kind, my: kind }, subject: { en: "s", my: "s" }, amount: null,
  at: "2026-12-24T03:30:00Z", needs: "manager", by: null, can_decide: true, ...over,
});
const notSetUp = new ApiError(400, { message: { en: "Approve the finance settings first.", my: "ဘဏ္ဍာရေးဆက်တင်ကို အရင်အတည်ပြုပါ။" }, fields: {} });

expect(countWaiting([row("expense", { needs: "admin" }), row("journal"), row("budget", { needs: "admin", can_decide: false })]))
  .toEqual({ total: 2, needYou: 1, capped: false });
expect(countWaiting([...Array.from({ length: 50 }, (_, i) => row("expense", { id: i })), row("budget")]).capped).toBe(true);
expect(countWaiting(Array.from({ length: 49 }, (_, i) => row("expense", { id: i }))).capped).toBe(false);
expect(countWaiting([])).toEqual({ total: 0, needYou: 0, capped: false });

const expense = (id: number) => row("expense", { id, title: { en: "Expense", my: "စရိတ်" } });
const refund = row("refund", { title: { en: "Refund", my: "ငွေပြန်အမ်း" } });
expect(kindOptions([expense(1), refund, expense(2)], "my")).toEqual([{ value: "expense", label: "စရိတ်" }, { value: "refund", label: "ငွေပြန်အမ်း" }]);
expect(kindLabel(row("payroll", { title: { en: "", my: "" } }), "en")).toBe("payroll");
expect(kindLabel(row("refund", { title: { en: "Refund", my: " " } }), "my")).toBe("Refund");
expect(pickLang({ en: "Cash office", my: "ငွေသားကောင်တာ" }, "my")).toBe("ငွေသားကောင်တာ");
expect(pickLang(null, "en")).toBe("");

expect(formatAmount("500000.00", "en")).toBe("500,000");
expect(formatAmount(1234.5, "en")).toBe("1,234.5");
expect(formatAmount(12, "my")).toBe(new Intl.NumberFormat("my").format(12));
expect(formatAmount(null, "en")).toBe("—");
expect(formatAmount("", "en")).toBe("—");
expect(formatDay("2026-12-23", "en")).toBe("Dec 23, 2026");
expect(formatDateTime("2026-12-24T03:30:00Z", "en")).toContain("Dec 24, 2026");
expect(formatDateTime("2026-12-24T03:30:00Z", "en")).toMatch(/10:00/);

const already = new ApiError(400, { message: { en: "This was already decided.", my: "ဤအရာကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။" }, fields: {} });
expect(financeErrorMessage(already, "my")).toBe("ဤအရာကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။");
expect(financeErrorMessage(already, "en")).toBe("This was already decided.");
expect(financeErrorMessage(new ApiError(502, "<html>Bad gateway</html>"), "en")).toBeNull(); // a body without a bilingual message
expect(financeErrorMessage(new Error("x"), "en")).toBeNull();
const fieldError = new ApiError(400, { message: { en: "Please check the marked fields.", my: "x" }, fields: { note: { en: "Too long.", my: "စာလုံးရေ များလွန်းပါသည်" } } });
expect(financeFieldError(fieldError, "note", "my")).toBe("စာလုံးရေ များလွန်းပါသည်");
expect(financeFieldError(fieldError, "amount", "en")).toBeNull();

expect(financeSetupState({ data: [], error: null })).toBe("ready");
expect(financeSetupState({ data: undefined, error: notSetUp })).toBe("not-set-up");
expect(financeSetupState({ data: undefined, error: new ApiError(400, { message: { en: "Reworded.", my: "x" }, fields: {} }) })).toBe("not-set-up");
expect(financeSetupState({ data: undefined, error: new ApiError(403, {}) })).toBe("forbidden");
expect(financeSetupState({ data: undefined, error: new ApiError(401, {}) })).toBe("signed-out");
expect(financeSetupState({ data: undefined, error: new ApiError(500, "x") })).toBe("error");
expect(financeSetupState({ data: undefined, error: null })).toBe("loading");
expect(financeSetupState({ data: [], error: new ApiError(500, "x") })).toBe("ready");

expect(isKnownKind("budget")).toBe(true);
expect(isKnownKind("refund")).toBe(false);
expect(isKnownKind("toString")).toBe(false);
expect(detailPath("reconciliation", 7)).toBe("/api/finance/reconciliations/7/");
expect(detailPath("journal", 3)).toBe("/api/finance/journals/3/");
expect(evidenceUrl(9)).toBe("/api/finance/files/expense/9/");

expect(yangonToday(new Date("2026-12-31T18:00:00Z"))).toBe("2027-01-01"); // 00:30 in Yangon
expect(yangonToday(new Date("2026-12-27T04:00:00Z"))).toBe("2026-12-27");
expect(defaultReportRange("2026-12-27")).toEqual({ start: "2026-12-01", end: "2026-12-27" });
expect(isFinanceTab("money")).toBe(true);
expect(isFinanceTab("ledger")).toBe(false);
expect(reportPath("cash-flow", "2026-12-01", "2026-12-27")).toBe("/api/finance/reports/cash-flow/?start=2026-12-01&end=2026-12-27");
expect(reportFileUrl("income", "2026-12-01", "2026-12-27", "my"))
  .toBe("/api/finance/reports/income/?start=2026-12-01&end=2026-12-27&file=xlsx&lang=my");

const read = (q: string) => readFinanceFilters(new URLSearchParams(q));
expect(read("")).toEqual({ tab: "", kind: "", report: "", start: "", end: "", page: 1 });
expect(read("tab=reports&report=trial-balance&start=2026-11-01&end=2026-11-30"))
  .toEqual({ tab: "reports", kind: "", report: "trial-balance", start: "2026-11-01", end: "2026-11-30", page: 1 });
expect(read("tab=approvals&kind=refund")).toMatchObject({ tab: "", kind: "refund" });
expect(read("tab=nope&report=income&kind=<b>&start=27-12-2026"))
  .toEqual({ tab: "", kind: "", report: "", start: "", end: "", page: 1 });

expect(rejectSchema.safeParse({ note: "  " }).error?.issues[0].message).toBe("reasonRequired");
expect(rejectSchema.parse({ note: " Over budget " })).toEqual({ note: "Over budget" });
expect(rejectSchema.safeParse({ note: "x".repeat(251) }).error?.issues[0].message).toBe("tooLong");
expect(approveSchema.parse({ note: "" })).toEqual({ note: "" });
expect(approveSchema.safeParse({ note: "x".repeat(251) }).success).toBe(false);

const col = (key: string, en: string, type: ReportColumn["type"]) => ({ key, en, my: en, type });
const income: FinanceReport = {
  title: { en: "Income and expense", my: "ဝင်ငွေနှင့် စရိတ်" },
  columns: [col("code", "Code", "text"), col("account", "Account", "name"), col("income", "Income", "money"), col("expense", "Expense", "money")],
  rows: [
    { code: "4040", account: { en: "Other fee income", my: "အခြားကြေးဝင်ငွေ" }, income: 750000, expense: null },
    { code: "5010", account: { en: "Electricity and water", my: "လျှပ်စစ်နှင့် ရေစရိတ်" }, income: null, expense: 230000 },
  ],
  totals: { income: 750000, expense: 230000 },
  summary: { en: "Surplus for these dates", my: "ဤကာလ ပိုငွေ", amount: 520000 },
};
expect(buildReportTable(income, "en", "Total")).toEqual({
  headers: [
    { key: "code", label: "Code", numeric: false }, { key: "account", label: "Account", numeric: false },
    { key: "income", label: "Income", numeric: true }, { key: "expense", label: "Expense", numeric: true },
  ],
  rows: [
    { key: "row-0", cells: ["4040", "Other fee income", "750,000", ""], isTotal: false },
    { key: "row-1", cells: ["5010", "Electricity and water", "", "230,000"], isTotal: false },
    { key: "total", cells: ["Total", "", "750,000", "230,000"], isTotal: true },
  ],
  summary: { label: "Surplus for these dates", amount: "520,000" },
});
expect(buildReportTable({ ...income, rows: [], totals: {}, summary: undefined }, "en", "Total").rows).toEqual([]);
expect(buildReportTable(income, "my", "စုစုပေါင်း").rows[0].cells[1]).toBe("အခြားကြေးဝင်ငွေ");
```

- [ ] **Step 2: Run them to verify they fail.** `cd frontend && npx vitest run lib/finance-oversight.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `types/finance-oversight.ts` and `lib/finance-oversight.ts` with the signatures above.
- [ ] **Step 4: Run them to verify they pass.** Same command. Expected: PASS.
- [ ] **Step 5: Implement the service** `services/finance-oversight.ts`, then **add every string** in the table to both message files and the glossary / "Please check" entries to `docs/i18n.md`. Run `npx vitest run lib/messages-parity.test.ts`. Expected: PASS.
- [ ] **Step 6: Write the failing shell tests** in `app/admin/finance/page.test.tsx` (pattern: `app/admin/academics/page.test.tsx`, but `next/navigation` mocked with `createNavigationMock("/admin/finance")` and `setTestUrl` in `beforeEach`).
  - **Per-path fixtures (pre-flight I2).** The mocked `fetch` answers by path, so these tests keep passing after Tasks 2 and 3 replace the stubs with real tabs that fetch:
    - `/api/finance/approvals/` → the test's answer (default `[]`)
    - `/api/finance/dashboard/` → a minimal valid `FinanceDashboard` (`{ today: "2026-12-27", spent: 0, money: 0, accounts: [], trend: [], to_pay: 0, over_budget: [], budget: null }`)
    - any `/api/finance/reports/...` → `{ title: { en: "Income and expense", my: "ဝင်ငွေနှင့် စရိတ်" }, columns: [], rows: [], totals: {} }`
    - anything else → 404 `{ message: { en: "Not found.", my: "ရှာမတွေ့ပါ။" }, fields: {} }`
    - The shell tests assert only shell things (tabs, h1, setup states), never a tab's content.
  - `shows the three tabs with Approvals selected by default`: tabs named "Approvals", "Money", "Reports"; "Approvals" has `aria-selected="true"`; the h1 is "Finance".
  - `opens the tab named in the URL`: `setTestUrl("/admin/finance", "?tab=reports")` before rendering → "Reports" selected.
  - `shows the not-set-up state on every tab for a school without Finance`: `GET /api/finance/approvals/` answers 400 with the `notSetUp` body above. Activate "Money", then "Reports". Radix tabs switch on `mousedown`, not `click`, so dispatch `new MouseEvent("mousedown", { bubbles: true, button: 0 })` on the trigger inside `act`. The mock follows the URL, so each switch re-renders. On each of the three tabs the text "Finance isn't set up for this school yet" is shown, and `host.querySelector('[role="alert"]')` is null. No `/api/finance/dashboard/` or `/reports/` request is made.
  - `shows a no-access state for a 403`: "You don't have access to Finance oversight", no tab list.
  - `offers a retry when Finance can't be loaded`: 500 → "We couldn't load Finance" and a "Try again" button that refetches `/api/finance/approvals/`.
- [ ] **Step 7: Implement the shell and the three stubs.** Run `npx vitest run app/admin/finance`. Expected: PASS.
- [ ] **Step 8: Verify.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass; the build lists `/admin/finance`. (The sidebar still says "Soon" for Finance until Task 4. That is expected.)
- [ ] **Step 9: Commit.**

```bash
git add frontend/test/url-navigation-mock.ts frontend/types/finance-oversight.ts frontend/lib/finance-oversight.ts \
  frontend/lib/finance-oversight.test.ts frontend/services/finance-oversight.ts frontend/app/admin/finance \
  frontend/messages/en.json frontend/messages/my.json docs/i18n.md
git commit -m "admin: finance oversight foundation (types, helpers, service, strings, page shell)" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Approvals tab, decision dialog and per-kind details

**Files:**
- Modify: `frontend/app/admin/finance/ApprovalsTab.tsx` (replace the stub)
- Create: `frontend/app/admin/finance/DecisionModal.tsx`, `frontend/app/admin/finance/ApprovalDetails.tsx`
- Test: `frontend/app/admin/finance/ApprovalsTab.test.tsx`, `frontend/app/admin/finance/DecisionModal.test.tsx`

**Interfaces:**
- Consumes: Task 1's `createNavigationMock` / `setTestUrl` (tests), `useFinanceApprovals`, `useApprovalDetail`, `useDecideApproval`, `readFinanceFilters`, `kindLabel`, `kindOptions`, `countWaiting`, `pickLang`, `formatAmount`, `formatDay`, `formatDateTime`, `financeErrorMessage`, `financeFieldError`, `isKnownKind`, `evidenceUrl`, `approveSchema`, `rejectSchema`, `asLocale`; `localName` from `lib/academic-helpers.ts`; `DataTable`, `Modal`, `ToneBadge`, `EmptyState`, `Loading`.
- Produces:
  - `ApprovalsTab()`: no props.
  - `DecisionModal({ row, onOpenChange, onDecided, returnFocusTo }: { row: ApprovalRow | null; onOpenChange: (open: boolean) => void; onDecided: (result: { decision: Decision; label: string }) => void; returnFocusTo: RefObject<HTMLElement | null> })`. Open when `row` isn't null.
  - `ApprovalDetails({ kind, id, data }: { kind: KnownKind; id: number; data: ApprovalDetailMap[KnownKind] })`: switches on `kind`.

- [ ] **Step 1: Write the failing tests.** The harness of the academics page tests (real `QueryClient`, mocked `fetch` answering by path, `NextIntlClientProvider`), with `next/navigation` mocked by Task 1's `createNavigationMock("/admin/finance")` and `setTestUrl("/admin/finance")` in `beforeEach`. Rows use the Task 1 `row()` shape. The journal row always has Finance's own title, `{ en: "Journal entry", my: "စာရင်းသွင်းချက်" }` (`approvals.py`); the expense row has `{ en: "Expense", my: "စရိတ်" }`.
  - `ApprovalsTab.test.tsx`:
    - `lists waiting requests newest first with type, subject, amount, asker and a Needs you badge`: rows (in API order) expense 9 (`needs: "admin"`, subject "Repairs and maintenance", amount 260000, by "Ma Su") then journal 3 (manager, `amount: null`). Row 1 contains "Expense · Repairs and maintenance", "260,000", "Ma Su" and "Needs you"; row 2 has no "Needs you" and shows "—" as its amount.
    - `filters by type, including a type the page doesn't know`: add a `refund` row (title "Refund"). The "Type" select options read `["All types", "Expense", "Journal entry", "Refund"]`. Choosing "Refund" (set the value, dispatch `change`) re-renders with one row, and `window.location.search` contains `kind=refund`.
    - `shows Burmese values and Burmese digits in Burmese`: locale `my`; the expense row shows `subject.my` and `new Intl.NumberFormat("my").format(260000)`.
    - `shows an empty state when nothing is waiting`: `[]` → "Nothing is waiting for a decision".
    - `offers all types again when a filter matches nothing`: `setTestUrl("/admin/finance", "?kind=budget")` before rendering, with no budget rows → "Nothing of this type is waiting." and a "Show all types" button. Clicking it re-renders with every row, and `window.location.search` no longer has `kind`.
    - `notes Finance's 50-row cap`: 50 expense rows → the `approvals.capped` text.
    - `approving from the dialog refreshes the list and announces it`: click row 1, detail `GET /api/finance/expenses/9/` answers, click "Approve" → `POST /api/finance/approvals/expense/9/approve/` with body `{"note":""}`; then a `role="status"` reads "Approved: Expense · Repairs and maintenance.", `/api/finance/approvals/` was fetched again, and focus is on the "Type" select.
  - `DecisionModal.test.tsx`:
    - `shows the expense facts and a link to the receipt`: detail `{ number: "EXP-2026-00031", kind: "expense", category: { id: 4, en: "Repairs and maintenance", my: "ပြုပြင်ထိန်းသိမ်းစရိတ်" }, supplier: { id: 2, en: "Sample Repairs", my: "နမူနာ ပြုပြင်ရေး" }, date: "2026-12-23", description: "Water pipe", amount: "260000.00", evidence: true, event_budget: null, over_budget: true, status: "submitted" }` plus an `approval` with `can_decide: true` and `needs: "admin"`. Shows "EXP-2026-00031", "Sample Repairs", "Dec 23, 2026", "Water pipe", "260,000 Ks" and "More than the budget"; the link "Open the receipt or bill" has `href="/api/finance/files/expense/9/"` and `target="_blank"`.
    - `shows a budget's name, type, dates, lines and total`: lines 50,000 + 30,000 → "Event", "Jan 1, 2090 – Jan 31, 2090", "Total planned" with "80,000".
    - `shows the facts of cash closings, journal entries and settings`: one render each: reconciliation shows "Counted" and "Difference"; journal shows "1000 Cash office" with "5,000" debit; settings shows "Expense limit" with "500,000 Ks".
    - `keeps Approve disabled until the details load`: detail fetch never resolves → "Approve" is `disabled`, "Reject" is enabled.
    - `lets the admin decide a type it doesn't know, from the row's facts`: row kind `refund`, title "Refund", subject "Ko Aung", amount 20000. No detail request is made. Shows "Refund", "Ko Aung", "20,000 Ks" and "More details for this type come in a later update." "Approve" → `POST /api/finance/approvals/refund/3/approve/`, and `onDecided` gets `{ decision: "approve", label: "Refund · Ko Aung" }`.
    - `requires a reason to reject and sends it trimmed`: "Reject", then "Reject request" with nothing typed → "Write the reason for rejecting." and no POST. Type `" Over budget "` → `POST .../reject/` with body `{"note":"Over budget"}`.
    - `shows Finance's message in the current language and refreshes when the decision fails`: locale `my`; the POST answers 400 with the `already` body → the Burmese message is shown, the dialog stays open, and `/api/finance/approvals/` is fetched again.
    - `shows a field error from Finance on the note`: 400 with `fields.note` → its text under the reason box.
    - `sends one request when Approve is pressed twice`: the POST is held unresolved; `await act(async () => { approve.click(); approve.click(); })` (both clicks inside one `act`, so no re-render between them) → exactly one POST to `/api/finance/approvals/expense/9/approve/`; then the button shows "Sending…" and is disabled. The same test repeats this for "Reject request" with a reason typed: one POST to `.../reject/`.
    - `hides the buttons when the details say it was already decided`: detail `status: "approved"` → "This request was already decided." and no "Approve" or "Reject" button.
    - `hides the buttons when the admin can't decide it`: `row.can_decide: false` → "You can't decide this request. Another approver has to."
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run app/admin/finance/ApprovalsTab.test.tsx app/admin/finance/DecisionModal.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement `ApprovalsTab`.**
  - Above the table: a labelled native "Type" select ("All types" + `kindOptions`), bound to `filters.kind` through `useUrlFilters(readFinanceFilters)`. It holds the `returnFocusTo` ref, because a decided row disappears.
  - A `role="status"` line (empty until a decision) with `approvals.approved` / `approvals.rejected`.
  - `DataTable` with `caption` `approvals.caption`, `rowKey` `${kind}-${id}`, `onRowClick` → open `DecisionModal`. Columns: Request (`requestLabel` with `kindLabel` and `pickLang(subject)`, then a warning `ToneBadge` "Needs you" when `needs === "admin"`), Amount (`formatAmount`, right-aligned), Asked by (`pickLang(by)` or "—"), Sent (`formatDateTime(at)`).
  - Rows stay in the API's order (newest first). Filtering is by `kind` only.
  - Empty states as in the tests. The `approvals.capped` note under the table when `countWaiting(rows).capped`.
- [ ] **Step 4: Implement `DecisionModal` and `ApprovalDetails`.**
  - **Title:** the request label. **Row facts** (`<dl>`): Type, What, Amount (`amountKs` or "—" for a null amount, whatever the kind), Asked by, Sent on, and the "Needs you" badge.
  - **Known kind:** `useApprovalDetail(row.kind, row.id, open)`. Loading → `Loading`. Error → `decision.detailError` (or Finance's message) with a Retry button. Data → `ApprovalDetails`.
  - **Unknown kind:** no request; the `decision.laterUpdate` note under the row facts.
  - **Facts per kind** (`ApprovalDetails`):
    - expense: Number, Kind (`details.expenseKinds.<kind>`, raw value if unknown), Category, Shop or supplier, Date, What it is for, Amount (label `decision.facts.amount`, value through `amountKs`; there is no `details.amount` key), Event budget (when set), the warning badge "More than the budget" when `over_budget`, and the receipt link (`evidenceUrl(id)`, `target="_blank"`, `rel="noopener noreferrer"`) when `evidence`.
    - budget: Name (`localName(name_en, name_my, locale)`), Kind (`details.budgetKinds.<kind>`), Dates (`dateRange` with `formatDay`), Replaces (when `revises`), a small table of lines (Category, Planned (Ks)) and Total planned. The sum is display only.
    - reconciliation: Cash or bank account, Date, Counted, Expected, Difference, Note ("—" when blank).
    - journal: Date, What happened (`memo`), Number (when set), and a lines table: Account (`code` + name), Debit (Ks), Credit (Ks). Zero shows as "".
    - settings: In force from, Expense limit, Refund limit, Discount limit (Ks), Discount limit (%), Round amounts to, Invoice prefix, Receipt prefix.
    - Long tables scroll inside their own box.
    - `useApprovalDetail` returns a union, so each `case` casts `data` to its kind's type (one cast per kind is expected).
  - **Who may decide:** buttons show only when `row.can_decide` and (no detail, or `detail.approval.can_decide` and `detail.status === "submitted"`). Otherwise show `decision.cannotDecide` or `decision.alreadyDecided`.
  - **Review mode** (default): an optional "Note" textarea (`approveSchema`), then "Reject" (outline) and "Approve" (primary). "Approve" is disabled while a known kind's details aren't loaded, and while sending.
  - **Reject mode:** the title becomes `decision.rejectTitle`; a required "Reason for rejecting" textarea with `decision.reasonHint` (`rejectSchema`); "Back" and "Reject request".
  - **Double-press guard (pre-flight I3):** `const inFlight = useRef(false)`. The submit handler returns at once when `inFlight.current` is true; otherwise it sets it to `true` **before** calling `mutate`, and the mutation's `onSettled` sets it back to `false`. Approve, Reject and Reject request are also `disabled` while `formState.isSubmitting || mutation.isPending`. The ref covers the gap before the pending state reaches the DOM (RHF awaits the Zod resolver before `mutate` runs).
  - **On submit:** `useDecideApproval().mutate({ kind, id, decision, note })`. While pending, the buttons are disabled and the pressed one reads "Sending…". On success: `onDecided({ decision, label })`, then close. On error: show `financeFieldError(err, "note")` under the textarea if there is one, otherwise `financeErrorMessage(err)` or `genericError` at form level. Keep the dialog open. The mutation already refreshes the list.
  - Pass `returnFocusTo` to `Modal`. Reset to review mode each time a new row opens.
- [ ] **Step 5: Run the tests.** Same command as Step 2. Expected: PASS.
- [ ] **Step 6: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 7: Commit.**

```bash
git add frontend/app/admin/finance/ApprovalsTab.tsx frontend/app/admin/finance/DecisionModal.tsx \
  frontend/app/admin/finance/ApprovalDetails.tsx frontend/app/admin/finance/ApprovalsTab.test.tsx \
  frontend/app/admin/finance/DecisionModal.test.tsx
git commit -m "admin: finance approvals tab with decision dialog and request details" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Money tab and Reports tab

**Files:**
- Modify: `frontend/app/admin/finance/MoneyTab.tsx`, `frontend/app/admin/finance/ReportsTab.tsx` (replace the stubs)
- Test: `frontend/app/admin/finance/MoneyTab.test.tsx`, `frontend/app/admin/finance/ReportsTab.test.tsx`

**Interfaces:**
- Consumes: Task 1's `createNavigationMock` / `setTestUrl` (tests), `useFinanceDashboard`, `useFinanceReport`, `readFinanceFilters`, `REPORT_NAMES`, `REPORT_LABEL_KEYS`, `yangonToday`, `defaultReportRange`, `reportFileUrl`, `buildReportTable`, `pickLang`, `formatAmount`, `formatDay`, `financeErrorMessage`, `asLocale`; `StatCard` (number values only, so this task doesn't depend on Task 4's change), `DataTable`, `EmptyState`, `Loading`, `FormInput`.
- Produces: `MoneyTab()` and `ReportsTab()`, no props.
- **No chart (planner's call).** The spec makes the trend optional. Finance's own dashboard already charts it, and the figures above answer "where is the money". So `trend` isn't shown and `recharts` isn't used.

- [ ] **Step 1: Write the failing tests.** Same harness as Task 2: mocked `fetch` answering by path, `next/navigation` mocked by `createNavigationMock("/admin/finance")`, `setTestUrl("/admin/finance")` in `beforeEach`. Change a select or a date input by setting its value with the native value setter and dispatching `change` / `input` inside `act`; the mock follows the URL, so the tab re-renders.
  - `MoneyTab.test.tsx`, with `dashboard = { today: "2026-12-27", spent: 680000, money: 19450000, accounts: [{ en: "Cash office", my: "ငွေသားကောင်တာ", kind: "cash", balance: 1150000 }, { en: "School bank account", my: "ကျောင်းဘဏ်စာရင်း", kind: "bank", balance: 18000000 }, { en: "KBZPay", my: "KBZPay", kind: "wallet", balance: 300000 }], trend: [], to_pay: 2, over_budget: [], budget: { planned: 8600000, used: 5000000 } }`:
    - `shows the total, this month's spending and the expenses still to pay`: StatCard pairs `["Money in all accounts (Ks)", "19,450,000"]`, `["Spent this month (Ks)", "680,000"]`, `["Approved expenses still to pay", "2"]`, and "Figures for Dec 27, 2026".
    - `lists each active payment method with its balance and the total`: rows "Cash office · Cash · 1,150,000", "School bank account · Bank · 18,000,000", "KBZPay · Mobile wallet · 300,000", then a total row whose cells are `["Total", "", "19,450,000"]`.
    - `shows the budget in force today, planned and used`: "Used 5,000,000 of 8,600,000 Ks (58%)" and the `money.budget.hint` text.
    - `says so when no budget covers today and no line is over`: `budget: null` → "No approved budget covers today."; `over_budget: []` → "No budget line is over."
    - `lists budget lines that are over`: one line `{ budget: { en: "School year budget", my: "ပညာသင်နှစ် ဘတ်ဂျက်" }, category: { id: 4, en: "Repairs and maintenance", my: "ပြုပြင်ထိန်းသိမ်းစရိတ်" }, over: 50000 }` → a row with those names and "50,000".
    - `uses Burmese names and digits in Burmese`: locale `my` → "ငွေသားကောင်တာ" and `new Intl.NumberFormat("my").format(1150000)`.
    - `offers a retry when the figures can't be loaded`: 500 → `role="alert"` with "We couldn't load Finance" and "Try again".
  - `ReportsTab.test.tsx`, with `vi.useFakeTimers({ toFake: ["Date"] })` and `vi.setSystemTime(new Date("2026-12-27T10:00:00+06:30"))` (so `yangonToday()` is 2026-12-27), and the Task 1 `income` report as the answer:
    - `opens the income report for this month by default`: fetch `/api/finance/reports/income/?start=2026-12-01&end=2026-12-27`; the "Report" select shows "Income and expense"; "Start date" is `2026-12-01`, "End date" is `2026-12-27`.
    - `builds the table from Finance's columns, rows and totals`: header cells `["Code", "Account", "Income", "Expense"]`; last row `["Total", "", "750,000", "230,000"]`; "Surplus for these dates" with "520,000".
    - `switches report and dates through the URL`: choose "Trial balance" → the tab re-renders and fetches `/api/finance/reports/trial-balance/?start=2026-12-01&end=2026-12-27`, `window.location.search` contains `report=trial-balance`, and the `reports.trialBalanceHint` text shows. Set "Start date" to 2026-11-01 → the next fetch has `start=2026-11-01`.
    - `does not ask Finance when the end date is before the start date`: `setTestUrl("/admin/finance", "?tab=reports&start=2026-12-20&end=2026-12-10")` before rendering → "The end date is before the start date." under "End date", no report fetch at all, and no "Download Excel" link.
    - `links Download Excel to the file in the current language`: locale `my` → the "Excel ဖိုင် ဒေါင်းလုဒ်လုပ်မည်" link has `href="/api/finance/reports/income/?start=2026-12-01&end=2026-12-27&file=xlsx&lang=my"` and a `download` attribute.
    - `shows Finance's message when the report fails`: 400 `{ message: { en: "The end date is before the start date.", my: "..." }, fields: {} }` → that English text in `role="alert"`.
    - `shows an empty state for dates with no records`: `rows: []` → "Nothing was recorded in these dates." The download link is still offered.
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run app/admin/finance/MoneyTab.test.tsx app/admin/finance/ReportsTab.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement `MoneyTab`.**
  - Three `StatCard`s in the dashboard's auto-fit grid: `Number(money)`, `Number(spent ?? 0)`, `to_pay`. Then `money.asOf` with `formatDay(today)`.
  - Section "Balance by payment method": `DataTable` (Payment method `pickLang`, Kind `money.kinds.<kind>` or the raw kind, Balance `formatAmount`) plus a total row from `money`. `DataTable` has no per-row class, so the total row is an extra row object (`isTotal: true`) whose cell renderers wrap their text in `<strong>`. Empty → `money.noAccounts`.
  - Section "Budget in force today" (controller ruling; supersedes the spec's "this year's budget"): `money.budget.used` with `formatAmount` values and `percent` from `useFormatter().number(used / planned, { style: "percent" })`; a plain progress bar (theme tokens, `aria-hidden`, capped at 100% wide), then `money.budget.hint`. `budget: null` → `money.budget.none`.
  - Section "Budget lines that are over": `DataTable` (Budget, Category, Over by (Ks)), empty → `money.over.none`.
  - Loading → `Loading`; error with no data → `EmptyState` `role="alert"` with Retry.
- [ ] **Step 4: Implement `ReportsTab`.**
  - State from the URL with `useUrlFilters(readFinanceFilters)`: `name = filters.report || "income"`; `start` / `end` from the URL, else `defaultReportRange(yangonToday())`. Finance's own default uses the date in `Asia/Yangon`, so the browser's time zone must not decide "today".
  - Controls in a wrapping row: a labelled native "Report" select (labels `reports.names.<REPORT_LABEL_KEYS[name]>`), "Start date" and "End date" `FormInput type="date"`, and the "Download Excel" link (`<a href={reportFileUrl(...)} download>` styled as a 40 px outline button). The link is hidden while the range is invalid.
  - `start > end` → `reports.endBeforeStart` under "End date" (`aria-invalid`), and `useFinanceReport(..., false)`.
  - `trial-balance` → `reports.trialBalanceHint` under the controls.
  - Table: `buildReportTable(report, locale, t("reports.total"))` rendered with `DataTable` (one column per header, numeric columns right-aligned). `DataTable` has no per-row class, so the cell renderers wrap a row's text in `<strong>` when `row.isTotal`. Then the summary line when present. Empty rows → `reports.empty`.
  - Error → `financeErrorMessage` (or `genericError`) in an `EmptyState` with `role="alert"` and Retry.
- [ ] **Step 5: Run the tests.** Same command as Step 2. Expected: PASS.
- [ ] **Step 6: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 7: Commit.**

```bash
git add frontend/app/admin/finance/MoneyTab.tsx frontend/app/admin/finance/ReportsTab.tsx \
  frontend/app/admin/finance/MoneyTab.test.tsx frontend/app/admin/finance/ReportsTab.test.tsx
git commit -m "admin: finance money and reports tabs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Dashboard card, StatCard note, Finance marked built

**Files:**
- Create: `frontend/app/admin/FinanceApprovalsCard.tsx`
- Modify: `frontend/components/StatCard.tsx`, `frontend/app/admin/page.tsx`, `frontend/lib/admin-nav.ts`, `frontend/e2e/foundation.spec.ts` (10 → **9** unbuilt sections, the count and the loop bound), `docs/team-guide.md` (both StatCard descriptions: the §4 bullet and the AI-prompt block, around line 253)
- Test: `frontend/components/shared-components.test.tsx`, `frontend/app/admin/FinanceApprovalsCard.test.tsx`, `frontend/app/admin/page.test.tsx`, `frontend/lib/admin-nav.test.ts`

**Interfaces:**
- Consumes: Task 1's `useFinanceApprovals`, `financeSetupState`, `countWaiting`; `StatCard`.
- Produces:
  - `StatCardProps.value: number | string | undefined`. A string is shown as given (the caller formats it, e.g. "50+"). A number is still formatted with `format.number`.
  - `StatCardProps.note?: ReactNode`: a muted line rendered **below the `<dl>`**, so `dt + dd` still read as one pair. Existing callers don't change. (Shared component: the Git lead reviews this change. The planner chose a backward-compatible prop over a second card component, which the team guide forbids.)
  - `FinanceApprovalsCard()`: a `next/link` to `/admin/finance` wrapping a `StatCard` (label `financeCard.label`, icon `Wallet`), with a visible focus ring:
    - `loading` and `signed-out` → `value={undefined}` (a 401 is mid-redirect through `providers.tsx`, so it shows loading, never an error)
    - ready → `value` = `format.number(total)`, plus `"+"` when `capped` (controller ruling: `"{total}+"`, e.g. "57+", supersedes the spec's literal "50+"); `note` = `financeCard.needYou` with `count: needYou` when `needYou > 0`
    - not set up → `value="—"`, `note` = `financeCard.notSetUp`
    - `forbidden` or `error` → `value="—"`, `note` = `financeCard.loadError`. Never `role="alert"`.

- [ ] **Step 1: Write the failing tests.**
  - `shared-components.test.tsx`, StatCard: `shows a preformatted value and a note below the pair`: `value="50+"`, `note="2 need you"` → `dd` text "50+"; the note text is in the card but not inside `dl`.
  - `FinanceApprovalsCard.test.tsx`:
    - `counts what the admin can decide and how many need them`: three `can_decide` rows (two with `needs: "admin"`) and one with `can_decide: false` → `dd` "3", text "2 need you", link `href="/admin/finance"`.
    - `adds a plus when a type reaches Finance's 50-row cap`: 50 expense rows → `dd` "50+"; 50 expense rows plus 7 budget rows → `dd` "57+".
    - `omits the need-you line when none need the admin`: two manager rows → no "need" text.
    - `shows no number for a school without Finance`: 400 → `dd` "—", "Finance isn't set up yet", no `[role="alert"]`.
    - `shows no number when approvals can't be loaded`: 500 → `dd` "—", "Couldn't load approvals".
    - `shows loading, not an error, when the session has expired`: 401 → `dd` "Loading…" and no "Couldn't load approvals".
    - `uses Burmese digits in Burmese`: locale `my`, one decidable row → `dd` is `new Intl.NumberFormat("my").format(1)`.
  - `app/admin/page.test.tsx`: `mockApi` also answers `/api/finance/approvals/` with `[]`. The first test's `cards()` becomes `[["Total students", "12"], ["Total teachers", "4"], ["Total staff", "2"], ["Finance approvals waiting", "0"]]`. The loading test expects four "Loading…" cards. The 403 and 500 tests stay as they are: the card lives only in the normal grid, so those states show no card.
  - `lib/admin-nav.test.ts`: `it("marks the dashboard, users, students, academics and finance as built", () => { expect(ADMIN_NAV.filter((i) => i.built).map((i) => i.key)).toEqual(["dashboard", "users", "students", "academics", "finance"]); });`
- [ ] **Step 2: Run them to verify they fail.** `npx vitest run components/shared-components.test.tsx app/admin/FinanceApprovalsCard.test.tsx app/admin/page.test.tsx lib/admin-nav.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The StatCard props, `FinanceApprovalsCard`, the card as the fourth item in the dashboard's normal grid, `finance` `built: true`, and the foundation e2e count 9 (comment, `toHaveCount` and loop bound). In `docs/team-guide.md`, update both StatCard descriptions: the §4 bullet ("dashboard metric (label, big number or preformatted text such as "50+", icon, optional note); pass `value={undefined}` while loading") and the AI-prompt block's "StatCard (label + number + icon; value undefined while loading)" → "StatCard (label + number or preformatted text + icon, optional note; value undefined while loading)".
- [ ] **Step 4: Run the tests.** Same command as Step 2. Expected: PASS.
- [ ] **Step 5: Verify.** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 6: Commit.**

```bash
git add frontend/app/admin/FinanceApprovalsCard.tsx frontend/app/admin/FinanceApprovalsCard.test.tsx \
  frontend/components/StatCard.tsx frontend/components/shared-components.test.tsx \
  frontend/app/admin/page.tsx frontend/app/admin/page.test.tsx frontend/lib/admin-nav.ts frontend/lib/admin-nav.test.ts \
  frontend/e2e/foundation.spec.ts docs/team-guide.md
git commit -m "admin: finance approvals card on the dashboard, finance marked built" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Integration, end-to-end test, PR

**Files:**
- Create: `frontend/e2e/finance-oversight.spec.ts`
- Modify: `README.md` (status line: add "and Finance oversight (Admin slice 4: approvals, money and Finance reports in the Admin portal)")
- Modify if needed: `frontend/app/admin/finance/page.test.tsx`. **Task 5 owns any later fix to Task 1's shell tests** once the real tabs from Tasks 2 and 3 are merged (pre-flight I2). Fix the fixtures, not the shell's behaviour.
- Local only, never committed: `frontend/playwright.3100.config.ts`

**Interfaces:**
- Consumes: every earlier task, merged into `dev/admin`; Finance's API as listed in the spec; the demo accounts `manager@demo.zeeqwat.test`, `admin@demo.zeeqwat.test`, `admin@e2e.zeeqwat.test` (password `Demo-pass-2026`).

- [ ] **Step 1: Check the merge.** `git log --oneline -8` on `dev/admin` shows the three `--no-ff` merges. `git status` is clean.
- [ ] **Step 2: Run the unit checks.** `cd frontend && npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass. If `app/admin/finance/page.test.tsx` fails only because a real tab now fetches something its fixtures don't answer, add that path to its per-path fixtures and commit separately (`git add frontend/app/admin/finance/page.test.tsx`; message `admin: finance shell tests answer the merged tabs' requests` plus the co-author line).
- [ ] **Step 3: Start a fresh e2e stack on 3100/8100.**
  - Create an empty Postgres database, e.g. `zeequat_e2e_fo` (`createdb`, or `psql -c "CREATE DATABASE zeequat_e2e_fo"`).
  - In `backend/`, with `POSTGRES_DB=zeequat_e2e_fo` and `FRONTEND_URL=http://localhost:3100` in the environment: `.venv/Scripts/python manage.py migrate`, then `.venv/Scripts/python manage.py seed_finance`. Expected: the output ends with "Finance is ready." and the four logins.
  - Start Django in the background with the same environment: `.venv/Scripts/python manage.py runserver 8100`.
  - Start Next in the background: `BACKEND_URL=http://localhost:8100 npx next dev -p 3100` in `frontend/`.
  - Write `frontend/playwright.3100.config.ts`: import the default config and override `use.baseURL` to `"http://localhost:3100"`.
- [ ] **Step 4: Write `finance-oversight.spec.ts`.**
  - **Conventions** (as in `academic-setup.spec.ts` and `finance.spec.ts`):
    - `const RUN = Date.now().toString().slice(-6)`; `test.use({ actionTimeout: 10_000 })`.
    - `signIn(page, email, landing: string)`: `/login`, right password, wait for `landing`. The manager signs in at `/login?next=%2Ffinance` and lands on `/finance`. Each user gets its own browser context.
    - `api(page)`: `page.request` with `X-CSRFToken` from the `csrftoken` cookie on POSTs.
    - `fitsWidth(page)`: `document.documentElement.scrollWidth <= window.innerWidth`.
  - **`admin approves and rejects Finance requests in Oversight`** (wrapped in `try/finally`):
    1. As the manager, `GET /api/finance/lookups/` → `category = expense_categories[0].id`.
    2. As the manager, two `POST /api/finance/budgets/` with `{ name_en: "E2E approve ${RUN}" | "E2E reject ${RUN}", name_my: "E2E ဘတ်ဂျက် ${RUN}", kind: "event", start: "2090-01-01", end: "2090-01-31", lines: [{ category, amount: "50000" }] }`. Each answers 201 with `status: "submitted"` and `approval.needs: "admin"`. Event budgets skip Finance's overlap check, and 2090 dates keep them out of this month's reports and the dashboard budget.
    3. As the demo admin, on `/admin` the link "Finance approvals waiting" shows a number (not "—"). Click it → `/admin/finance`.
    4. Choose "Budget" in "Type". The row "Budget · E2E approve ${RUN}" shows "Needs you". Open it: the dialog shows "E2E approve ${RUN}" and "Event", and a "50,000" cell: `dialog.getByRole("cell", { name: "50,000", exact: true }).first()`. The line and "Total planned" both show 50,000, so a bare `getByText("50,000")` breaks Playwright's strict mode. Click "Approve". The dialog closes, the status reads "Approved: Budget · E2E approve ${RUN}.", and the row is gone.
    5. `GET /api/finance/budgets/<id1>/` as the admin → `status: "approved"`.
    6. Open "Budget · E2E reject ${RUN}", click "Reject", then "Reject request" with no reason → "Write the reason for rejecting." is shown and no POST to `/api/finance/approvals/` was sent (record POSTs with `page.on("request")`). Type `Not needed (E2E ${RUN})` and submit → the row is gone.
    7. `GET /api/finance/budgets/<id2>/` → `status: "rejected"` and `approval.note` is `Not needed (E2E ${RUN})`.
    - **`finally`:** as the admin, any of the two budgets still `submitted` is rejected through the API with note `E2E cleanup ${RUN}`. A failed cleanup is logged, never thrown over the flow's own error. Decided budgets can't be deleted (Finance has no delete).
  - **`money and reports show the demo school's figures`** (read-only, demo admin): the Money tab shows "School bank account" and "KBZPay" with balances, and "Budget in force today". The Reports tab: choose "Trial balance" → a cell "Cash office". "Download Excel" → a download whose `suggestedFilename()` matches `/^trial-balance-\d{4}-\d{2}-\d{2}\.xlsx$/`.
  - **`Finance oversight fits a phone`**, inside `test.describe("on a phone", () => { test.use({ viewport: { width: 390, height: 844 } }); … })` so the viewport applies only to this test (read-only, demo admin): `/admin` fits and shows the card. On `/admin/finance`, each of the three tabs is reachable and the page fits after its content shows. If the Approvals list has a row, open it: the dialog's bounding box is at most 390 px wide; press Escape.
  - **`a school without Finance sees a calm state`** (read-only, `admin@e2e.zeeqwat.test`): on `/admin` the card shows "Finance isn't set up yet". On `/admin/finance`, each tab shows "Finance isn't set up for this school yet", and `page.getByRole("main").getByRole("alert")` has count 0.
- [ ] **Step 5: Run the new spec, then the whole suite, then the new spec again.** `cd frontend && npx playwright test --config playwright.3100.config.ts e2e/finance-oversight.spec.ts`, then `npx playwright test --config playwright.3100.config.ts`, then the first command again (rerun safety). Expected: all green, including foundation with 9 unbuilt sections and `finance.spec.ts` after this spec.
- [ ] **Step 6: Stop the two servers this task started** (by PID). Leave the e2e database and report its name.
- [ ] **Step 7: Commit.** Don't add `playwright.3100.config.ts`.

```bash
git add frontend/e2e/finance-oversight.spec.ts README.md
git commit -m "admin: finance oversight end-to-end tests" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
- [ ] **Step 8: Push and open the PR only when the owner says so.** Then: `git push`, and `gh pr create --base main --head dev/admin --title "Admin: Finance Oversight (approvals, money, reports)"` with a body that has the summary, desktop and 390 px screenshots, the test results, and three notes for Sai: the first-settings gap in a school that isn't seeded; that `docs/finance.md` still says approvals go through the API only; and that each e2e run leaves a decided "E2E approve NNNNNN" event budget (approved) and an "E2E reject NNNNNN" one (rejected) in the demo school, visible in Finance's Budgets page and event-budget picker, because Finance has no delete. The body ends with the Claude Code line. Don't merge.
