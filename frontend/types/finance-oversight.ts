// Shapes of the Finance API responses that Admin's Finance Oversight page reads
// (/api/finance/approvals|dashboard|reports|<kind>s/<id>/). Admin talks to
// Finance only over HTTP, so these are Admin's own copy, not imports from the
// Finance frontend.

/** A value Finance sends in both UI languages. */
export type Bilingual = { en: string; my: string };

/**
 * Money: detail endpoints (DRF serializers) send decimal strings ("500000.00");
 * approvals/, dashboard/ and reports/ send plain numbers.
 */
export type Money = string | number;

/** A linked record (category, supplier, account, budget) as Finance names it. */
export type FinanceRef = { id: number; en: string; my: string; code?: string };

/** One row of GET approvals/: at most 50 per kind, newest first. */
export interface ApprovalRow {
  kind: string;
  id: number;
  page: string;
  title: Bilingual;
  subject: Bilingual;
  /** null for kinds without an amount (budgets, reconciliations, journals, settings). */
  amount: Money | null;
  at: string;
  needs: "admin" | "manager";
  by: Bilingual | null;
  can_decide: boolean;
}

export type Decision = "approve" | "reject";

export interface DecisionResult {
  id: number;
  status: string;
}

/** GET dashboard/. */
export interface FinanceDashboard {
  today: string;
  spent: Money | null;
  money: Money;
  accounts: { en: string; my: string; kind: string; balance: Money }[];
  trend: { month: string; income: Money; spent: Money }[];
  to_pay: number;
  over_budget: { budget: Bilingual; category: FinanceRef; over: Money }[];
  budget: { planned: Money; used: Money } | null;
}

export type ReportName = "income" | "cash-flow" | "trial-balance" | "budget";

export interface ReportColumn {
  key: string;
  en: string;
  my: string;
  type: "money" | "text" | "name";
}

export type ReportCell = string | number | Bilingual | null;

/** GET reports/<name>/?start=&end=. */
export interface FinanceReport {
  title: Bilingual;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
  totals: Record<string, Money>;
  summary?: Bilingual & { amount: Money };
}

/** The `approval` block every detail endpoint carries. */
export interface ApprovalInfo {
  kind: string;
  by: Bilingual | null;
  at: string;
  decided_by: Bilingual | null;
  decided_at: string | null;
  note: string;
  own: boolean;
  needs: "admin" | "manager" | null;
  can_decide: boolean;
}

/** Fields every detail endpoint sends. */
interface DetailBase {
  id: number;
  created_at: string;
  status: string;
  approval: ApprovalInfo;
}

export interface ExpenseDetail extends DetailBase {
  number: string;
  kind: string;
  category: FinanceRef;
  supplier: FinanceRef | null;
  date: string;
  description: string;
  amount: Money;
  evidence: boolean;
  event_budget: FinanceRef | null;
  over_budget: boolean;
}

export interface BudgetDetail extends DetailBase {
  name_en: string;
  name_my: string;
  kind: string;
  start: string;
  end: string;
  revises: FinanceRef | null;
  lines: { id: number; category: FinanceRef; amount: Money }[];
}

export interface ReconciliationDetail extends DetailBase {
  account: FinanceRef;
  date: string;
  counted: Money;
  expected: Money;
  difference: Money;
  note: string;
}

export interface JournalDetail extends DetailBase {
  number: string;
  date: string;
  memo: string;
  lines: { id: number; account: FinanceRef; debit: Money; credit: Money }[];
}

export interface SettingsDetail extends DetailBase {
  effective_from: string;
  rounding: number;
  invoice_prefix: string;
  receipt_prefix: string;
  expense_limit: Money;
  refund_limit: Money;
  discount_amount_limit: Money;
  discount_percent_limit: Money;
}

/** The detail shape of each kind Admin knows (see `DETAIL_PATHS`). */
export interface ApprovalDetailMap {
  expense: ExpenseDetail;
  budget: BudgetDetail;
  reconciliation: ReconciliationDetail;
  journal: JournalDetail;
  settings: SettingsDetail;
}
