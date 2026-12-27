import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import type { ApprovalRow, FinanceReport, ReportColumn } from "@/types/finance-oversight";

import {
  approveSchema,
  buildReportTable,
  countWaiting,
  defaultReportRange,
  detailPath,
  evidenceUrl,
  financeErrorMessage,
  financeFieldError,
  financeSetupState,
  formatAmount,
  formatDateTime,
  formatDay,
  isFinanceTab,
  isKnownKind,
  kindLabel,
  kindOptions,
  pickLang,
  readFinanceFilters,
  rejectSchema,
  reportFileUrl,
  reportPath,
  yangonToday,
} from "./finance-oversight";

const row = (kind: string, over: Partial<ApprovalRow> = {}): ApprovalRow => ({
  kind,
  id: 1,
  page: "x",
  title: { en: kind, my: kind },
  subject: { en: "s", my: "s" },
  amount: null,
  at: "2026-12-24T03:30:00Z",
  needs: "manager",
  by: null,
  can_decide: true,
  ...over,
});
const notSetUp = new ApiError(400, {
  message: { en: "Approve the finance settings first.", my: "ဘဏ္ဍာရေးဆက်တင်ကို အရင်အတည်ပြုပါ။" },
  fields: {},
});

describe("countWaiting", () => {
  it("counts what the admin can decide, what needs an admin, and whether a kind hit the cap", () => {
    expect(
      countWaiting([row("expense", { needs: "admin" }), row("journal"), row("budget", { needs: "admin", can_decide: false })]),
    ).toEqual({ total: 2, needYou: 1, capped: false });
    expect(countWaiting([...Array.from({ length: 50 }, (_, i) => row("expense", { id: i })), row("budget")]).capped).toBe(true);
    expect(countWaiting(Array.from({ length: 49 }, (_, i) => row("expense", { id: i }))).capped).toBe(false);
    expect(countWaiting([])).toEqual({ total: 0, needYou: 0, capped: false });
  });
});

describe("kindOptions, kindLabel and pickLang", () => {
  it("lists each kind once with the API's title, falling back to English, then the raw kind", () => {
    const expense = (id: number) => row("expense", { id, title: { en: "Expense", my: "စရိတ်" } });
    const refund = row("refund", { title: { en: "Refund", my: "ငွေပြန်အမ်း" } });
    expect(kindOptions([expense(1), refund, expense(2)], "my")).toEqual([
      { value: "expense", label: "စရိတ်" },
      { value: "refund", label: "ငွေပြန်အမ်း" },
    ]);
    expect(kindLabel(row("payroll", { title: { en: "", my: "" } }), "en")).toBe("payroll");
    expect(kindLabel(row("refund", { title: { en: "Refund", my: " " } }), "my")).toBe("Refund");
    expect(pickLang({ en: "Cash office", my: "ငွေသားကောင်တာ" }, "my")).toBe("ငွေသားကောင်တာ");
    expect(pickLang(null, "en")).toBe("");
  });
});

describe("formatAmount, formatDay and formatDateTime", () => {
  it("formats money strings and numbers, and shows a dash for no value", () => {
    expect(formatAmount("500000.00", "en")).toBe("500,000");
    expect(formatAmount(1234.5, "en")).toBe("1,234.5");
    expect(formatAmount(12, "my")).toBe(new Intl.NumberFormat("my").format(12));
    expect(formatAmount(null, "en")).toBe("—");
    expect(formatAmount("", "en")).toBe("—");
  });

  it("keeps a day on its date and shows times in Yangon", () => {
    expect(formatDay("2026-12-23", "en")).toBe("Dec 23, 2026");
    expect(formatDateTime("2026-12-24T03:30:00Z", "en")).toContain("Dec 24, 2026");
    expect(formatDateTime("2026-12-24T03:30:00Z", "en")).toMatch(/10:00/);
  });
});

describe("financeErrorMessage and financeFieldError", () => {
  it("reads Finance's bilingual message in the UI language, else null", () => {
    const already = new ApiError(400, {
      message: { en: "This was already decided.", my: "ဤအရာကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။" },
      fields: {},
    });
    expect(financeErrorMessage(already, "my")).toBe("ဤအရာကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။");
    expect(financeErrorMessage(already, "en")).toBe("This was already decided.");
    expect(financeErrorMessage(new ApiError(502, "<html>Bad gateway</html>"), "en")).toBeNull(); // a body without a bilingual message
    expect(financeErrorMessage(new Error("x"), "en")).toBeNull();
  });

  it("reads one field's bilingual error, else null", () => {
    const fieldError = new ApiError(400, {
      message: { en: "Please check the marked fields.", my: "x" },
      fields: { note: { en: "Too long.", my: "စာလုံးရေ များလွန်းပါသည်" } },
    });
    expect(financeFieldError(fieldError, "note", "my")).toBe("စာလုံးရေ များလွန်းပါသည်");
    expect(financeFieldError(fieldError, "amount", "en")).toBeNull();
  });
});

describe("financeSetupState", () => {
  it("reads the approvals query: ready, not set up, forbidden, signed out, error or loading", () => {
    expect(financeSetupState({ data: [], error: null })).toBe("ready");
    expect(financeSetupState({ data: undefined, error: notSetUp })).toBe("not-set-up");
    expect(
      financeSetupState({ data: undefined, error: new ApiError(400, { message: { en: "Reworded.", my: "x" }, fields: {} }) }),
    ).toBe("not-set-up");
    expect(financeSetupState({ data: undefined, error: new ApiError(403, {}) })).toBe("forbidden");
    expect(financeSetupState({ data: undefined, error: new ApiError(401, {}) })).toBe("signed-out");
    expect(financeSetupState({ data: undefined, error: new ApiError(500, "x") })).toBe("error");
    expect(financeSetupState({ data: undefined, error: null })).toBe("loading");
    expect(financeSetupState({ data: [], error: new ApiError(500, "x") })).toBe("ready");
  });
});

describe("kinds and paths", () => {
  it("knows the detail endpoints of the five known kinds, and only those", () => {
    expect(isKnownKind("budget")).toBe(true);
    expect(isKnownKind("refund")).toBe(false);
    expect(isKnownKind("toString")).toBe(false);
    expect(detailPath("reconciliation", 7)).toBe("/api/finance/reconciliations/7/");
    expect(detailPath("journal", 3)).toBe("/api/finance/journals/3/");
    expect(evidenceUrl(9)).toBe("/api/finance/files/expense/9/");
  });
});

describe("dates, tabs and report paths", () => {
  it("uses Yangon's today and the month so far as the default report range", () => {
    expect(yangonToday(new Date("2026-12-31T18:00:00Z"))).toBe("2027-01-01"); // 00:30 in Yangon
    expect(yangonToday(new Date("2026-12-27T04:00:00Z"))).toBe("2026-12-27");
    expect(defaultReportRange("2026-12-27")).toEqual({ start: "2026-12-01", end: "2026-12-27" });
  });

  it("narrows tab names and builds report URLs", () => {
    expect(isFinanceTab("money")).toBe(true);
    expect(isFinanceTab("ledger")).toBe(false);
    expect(reportPath("cash-flow", "2026-12-01", "2026-12-27")).toBe(
      "/api/finance/reports/cash-flow/?start=2026-12-01&end=2026-12-27",
    );
    expect(reportFileUrl("income", "2026-12-01", "2026-12-27", "my")).toBe(
      "/api/finance/reports/income/?start=2026-12-01&end=2026-12-27&file=xlsx&lang=my",
    );
  });
});

describe("readFinanceFilters", () => {
  it("keeps valid values, leaves defaults out and drops anything else", () => {
    const read = (q: string) => readFinanceFilters(new URLSearchParams(q));
    expect(read("")).toEqual({ tab: "", kind: "", report: "", start: "", end: "", page: 1 });
    expect(read("tab=reports&report=trial-balance&start=2026-11-01&end=2026-11-30")).toEqual({
      tab: "reports",
      kind: "",
      report: "trial-balance",
      start: "2026-11-01",
      end: "2026-11-30",
      page: 1,
    });
    expect(read("tab=approvals&kind=refund")).toMatchObject({ tab: "", kind: "refund" });
    expect(read("tab=nope&report=income&kind=<b>&start=27-12-2026")).toEqual({
      tab: "",
      kind: "",
      report: "",
      start: "",
      end: "",
      page: 1,
    });
  });
});

describe("approveSchema and rejectSchema", () => {
  it("trims the note, requires a reason to reject and allows 250 characters", () => {
    expect(rejectSchema.safeParse({ note: "  " }).error?.issues[0].message).toBe("reasonRequired");
    expect(rejectSchema.parse({ note: " Over budget " })).toEqual({ note: "Over budget" });
    expect(rejectSchema.safeParse({ note: "x".repeat(251) }).error?.issues[0].message).toBe("tooLong");
    expect(approveSchema.parse({ note: "" })).toEqual({ note: "" });
    expect(approveSchema.safeParse({ note: "x".repeat(251) }).success).toBe(false);
  });
});

describe("buildReportTable", () => {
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

  it("formats each cell by column type and adds a total row and the summary", () => {
    expect(buildReportTable(income, "en", "Total")).toEqual({
      headers: [
        { key: "code", label: "Code", numeric: false },
        { key: "account", label: "Account", numeric: false },
        { key: "income", label: "Income", numeric: true },
        { key: "expense", label: "Expense", numeric: true },
      ],
      rows: [
        { key: "row-0", cells: ["4040", "Other fee income", "750,000", ""], isTotal: false },
        { key: "row-1", cells: ["5010", "Electricity and water", "", "230,000"], isTotal: false },
        { key: "total", cells: ["Total", "", "750,000", "230,000"], isTotal: true },
      ],
      summary: { label: "Surplus for these dates", amount: "520,000" },
    });
  });

  it("adds no total row to an empty report and reads names in Burmese", () => {
    expect(buildReportTable({ ...income, rows: [], totals: {}, summary: undefined }, "en", "Total").rows).toEqual([]);
    expect(buildReportTable(income, "my", "စုစုပေါင်း").rows[0].cells[1]).toBe("အခြားကြေးဝင်ငွေ");
  });
});
