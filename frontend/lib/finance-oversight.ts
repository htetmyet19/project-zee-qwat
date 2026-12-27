// Pure helpers for Admin's Finance Oversight page (/admin/finance): Finance's
// paths, bilingual values, money and date formatting, error reading, the
// waiting count, the report table, the URL filters and the decision forms.
// Admin never re-implements a Finance rule here; it only reads what Finance sends.

import { z } from "zod";

import { readPage } from "@/hooks/use-url-filters";
import type { Locale } from "@/i18n/request";
import { ApiError } from "@/lib/api";
import type { ApprovalRow, Bilingual, FinanceReport, Money, ReportName } from "@/types/finance-oversight";

/** Finance's GET approvals/ returns at most this many rows of each kind, newest first. */
export const FINANCE_LIST_CAP = 50;

export const REPORT_NAMES: readonly ReportName[] = ["income", "cash-flow", "trial-balance", "budget"];

/** Each report's label key under `admin.financeOversight.reports.names`. */
export const REPORT_LABEL_KEYS: Record<ReportName, "income" | "cashFlow" | "trialBalance" | "budget"> = {
  income: "income",
  "cash-flow": "cashFlow",
  "trial-balance": "trialBalance",
  budget: "budget",
};

/** The kinds Admin shows details for, and their Finance detail endpoint. */
export const DETAIL_PATHS = {
  expense: "expenses",
  budget: "budgets",
  reconciliation: "reconciliations",
  journal: "journals",
  settings: "settings",
} as const;

export type KnownKind = keyof typeof DETAIL_PATHS;

/** Whether Admin has a detail view for `kind` (own keys only, so "toString" isn't one). */
export function isKnownKind(kind: string): kind is KnownKind {
  return Object.hasOwn(DETAIL_PATHS, kind);
}

/** `/api/finance/<path>/<id>/`, e.g. `/api/finance/journals/3/`. */
export function detailPath(kind: KnownKind, id: number): string {
  return `/api/finance/${DETAIL_PATHS[kind]}/${id}/`;
}

/** An expense's receipt or bill (a school admin may read it). */
export function evidenceUrl(expenseId: number): string {
  return `/api/finance/files/expense/${expenseId}/`;
}

/** next-intl's locale string as one of ours: "my" stays, anything else is "en". */
export function asLocale(locale: string): Locale {
  return locale === "my" ? "my" : "en";
}

/** The UI language's value when it isn't blank, otherwise English ("" for no value). */
export function pickLang(value: Bilingual | null | undefined, locale: Locale): string {
  if (!value) return "";
  const own = value[locale];
  if (typeof own === "string" && own.trim()) return own;
  return typeof value.en === "string" ? value.en : "";
}

/** An approval type's name: Finance's title, else the raw kind (a type Finance didn't title). */
export function kindLabel(row: Pick<ApprovalRow, "kind" | "title">, locale: Locale): string {
  const label = pickLang(row.title, locale);
  return label.trim() ? label : row.kind;
}

/** The type filter's choices: each kind once, in first-seen order, including kinds Admin doesn't know. */
export function kindOptions(rows: ApprovalRow[], locale: Locale): { value: string; label: string }[] {
  const options = new Map<string, string>();
  for (const row of rows) {
    if (!options.has(row.kind)) options.set(row.kind, kindLabel(row, locale));
  }
  return Array.from(options, ([value, label]) => ({ value, label }));
}

/**
 * `total`: rows the admin can decide; `needYou`: those that need an admin;
 * `capped`: some kind reached Finance's 50-row cap, so there may be more.
 */
export function countWaiting(rows: ApprovalRow[]): { total: number; needYou: number; capped: boolean } {
  const perKind = new Map<string, number>();
  let total = 0;
  let needYou = 0;
  for (const row of rows) {
    perKind.set(row.kind, (perKind.get(row.kind) ?? 0) + 1);
    if (row.can_decide) {
      total += 1;
      if (row.needs === "admin") needYou += 1;
    }
  }
  const capped = Array.from(perKind.values()).some((count) => count >= FINANCE_LIST_CAP);
  return { total, needYou, capped };
}

/** Money in the UI language, up to 2 decimals; "—" for no value. */
export function formatAmount(value: Money | null | undefined, locale: Locale): string {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return "—";
  const number = Number(value);
  if (Number.isNaN(number)) return "—";
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(number);
}

/** A `YYYY-MM-DD` day, formatted in UTC so it never shifts a day. */
export function formatDay(day: string, locale: Locale): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

/** A timestamp in Finance's time zone (Asia/Yangon). */
export function formatDateTime(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" }).format(
    date,
  );
}

function isBilingual(value: unknown): value is Bilingual {
  return typeof value === "object" && value !== null && typeof (value as { en?: unknown }).en === "string";
}

/** The parsed body of an `ApiError`, if it is a JSON object. */
function errorBody(err: unknown): Record<string, unknown> | null {
  if (!(err instanceof ApiError)) return null;
  const data = err.data;
  return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : null;
}

/**
 * Finance's error message (`{"message": {"en", "my"}}`) in the UI language, or
 * null for a body without one (a proxy error page, say): show `genericError` then.
 */
export function financeErrorMessage(err: unknown, locale: Locale): string | null {
  const message = errorBody(err)?.message;
  if (!isBilingual(message)) return null;
  const text = pickLang(message, locale);
  return text.trim() ? text : null;
}

/** Finance's error for one field (`{"fields": {"<name>": {"en", "my"}}}`) in the UI language, or null. */
export function financeFieldError(err: unknown, field: string, locale: Locale): string | null {
  const fields = errorBody(err)?.fields;
  if (typeof fields !== "object" || fields === null || !Object.hasOwn(fields, field)) return null;
  const value = (fields as Record<string, unknown>)[field];
  if (!isBilingual(value)) return null;
  const text = pickLang(value, locale);
  return text.trim() ? text : null;
}

export type FinanceSetup = "loading" | "ready" | "not-set-up" | "forbidden" | "signed-out" | "error";

/**
 * The page's state, read from the GET approvals/ query only. Its one 400 comes
 * from Finance's `settings_for` ("Approve the finance settings first."), so any
 * 400 means the school's Finance isn't set up (the text isn't matched).
 * dashboard/ and reports/ answer 200 with empty data for such a school, so
 * don't use this for them. Data present wins: a failed refresh keeps the list.
 */
export function financeSetupState(query: { data: unknown; error: unknown }): FinanceSetup {
  if (query.data !== undefined) return "ready";
  if (query.error instanceof ApiError) {
    if (query.error.status === 400) return "not-set-up";
    if (query.error.status === 401) return "signed-out";
    if (query.error.status === 403) return "forbidden";
  }
  if (query.error) return "error";
  return "loading";
}

/** Today as `YYYY-MM-DD` in Finance's time zone (Django's TIME_ZONE), not the browser's. */
export function yangonToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(now);
}

/** The reports' default dates: the first of today's month to today. */
export function defaultReportRange(today: string): { start: string; end: string } {
  return { start: `${today.slice(0, 8)}01`, end: today };
}

export const FINANCE_TABS = ["approvals", "money", "reports"] as const;

export function isFinanceTab(value: string): value is (typeof FINANCE_TABS)[number] {
  return (FINANCE_TABS as readonly string[]).includes(value);
}

/** `/api/finance/reports/<name>/?start=<start>&end=<end>`. */
export function reportPath(name: ReportName, start: string, end: string): string {
  return `/api/finance/reports/${name}/?${new URLSearchParams({ start, end }).toString()}`;
}

/** The report as an Excel file, with labels in the UI language. */
export function reportFileUrl(name: ReportName, start: string, end: string, locale: Locale): string {
  return `${reportPath(name, start, end)}&file=xlsx&lang=${locale}`;
}

export interface ReportTable {
  headers: { key: string; label: string; numeric: boolean }[];
  rows: { key: string; cells: string[]; isTotal: boolean }[];
  summary: { label: string; amount: string } | null;
}

/**
 * A Finance report as display text: money through `formatAmount` (no value is
 * ""), names through `pickLang`, text as is. A total row is added when there
 * are rows and Finance sent totals.
 */
export function buildReportTable(report: FinanceReport, locale: Locale, totalLabel: string): ReportTable {
  const headers = report.columns.map((column) => ({
    key: column.key,
    label: pickLang(column, locale),
    numeric: column.type === "money",
  }));

  const rows: ReportTable["rows"] = report.rows.map((row, index) => ({
    key: `row-${index}`,
    cells: report.columns.map((column) => {
      const cell = row[column.key];
      if (cell === null || cell === undefined || cell === "") return "";
      if (typeof cell === "object") return pickLang(cell, locale);
      return column.type === "money" ? formatAmount(cell, locale) : String(cell);
    }),
    isTotal: false,
  }));

  if (rows.length > 0 && Object.keys(report.totals).length > 0) {
    rows.push({
      key: "total",
      cells: report.columns.map((column, index) => {
        if (index === 0) return totalLabel;
        if (column.type === "money" && Object.hasOwn(report.totals, column.key)) {
          return formatAmount(report.totals[column.key], locale);
        }
        return "";
      }),
      isTotal: true,
    });
  }

  const summary = report.summary
    ? { label: pickLang(report.summary, locale), amount: formatAmount(report.summary.amount, locale) }
    : null;

  return { headers, rows, summary };
}

/**
 * The page's URL state. Defaults (the Approvals tab, the income report) stay
 * out of the URL. Every tab reads the URL with this one reader, so a tab's
 * filter change keeps the other tabs' keys.
 */
export type FinanceFilters = {
  tab: "" | "money" | "reports";
  kind: string;
  report: "" | Exclude<ReportName, "income">;
  start: string;
  end: string;
  page: number;
};

const KIND_PATTERN = /^[a-z][a-z0-9_-]*$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function readFinanceFilters(params: URLSearchParams): FinanceFilters {
  const tab = params.get("tab") ?? "";
  const kind = params.get("kind") ?? "";
  const report = params.get("report") ?? "";
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  return {
    tab: tab === "money" || tab === "reports" ? tab : "",
    kind: KIND_PATTERN.test(kind) ? kind : "",
    report: report === "cash-flow" || report === "trial-balance" || report === "budget" ? report : "",
    start: DAY_PATTERN.test(start) ? start : "",
    end: DAY_PATTERN.test(end) ? end : "",
    page: readPage(params),
  };
}

// Finance's NoteInput allows 250 characters. Messages are keys under
// `admin.financeOversight.errors`.
export const approveSchema = z.object({ note: z.string().trim().max(250, "tooLong") });
export const rejectSchema = z.object({ note: z.string().trim().min(1, "reasonRequired").max(250, "tooLong") });
