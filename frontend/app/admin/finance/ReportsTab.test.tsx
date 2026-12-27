// The Reports tab, driven with a real QueryClient, a fetch that answers by path
// and a next/navigation mock that follows the URL: the default report and
// dates (today in Asia/Yangon), the table, switching report and dates through
// the URL, an invalid range, the Excel link, errors and an empty report.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { FinanceReport, ReportColumn } from "@/types/finance-oversight";

import { ReportsTab } from "./ReportsTab";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/finance"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const col = (key: string, label: string, type: ReportColumn["type"]) => ({ key, en: label, my: label, type });
const income: FinanceReport = {
  title: { en: "Income and expense", my: "ဝင်ငွေနှင့် စရိတ်" },
  columns: [
    col("code", "Code", "text"),
    col("account", "Account", "name"),
    col("income", "Income", "money"),
    col("expense", "Expense", "money"),
  ],
  rows: [
    { code: "4040", account: { en: "Other fee income", my: "အခြားကြေးဝင်ငွေ" }, income: 750000, expense: null },
    { code: "5010", account: { en: "Electricity and water", my: "လျှပ်စစ်နှင့် ရေစရိတ်" }, income: null, expense: 230000 },
  ],
  totals: { income: 750000, expense: 230000 },
  summary: { en: "Surplus for these dates", my: "ဤကာလ ပိုငွေ", amount: 520000 },
};

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/** Answers every GET reports/<name>/ with `answer`; anything else is a 404. */
function stubApi(answer: () => Promise<Response> = () => json(200, income)) {
  const fetchMock = vi.fn((url: string) => {
    if (url.startsWith("/api/finance/reports/")) return answer();
    return json(404, { message: { en: "Not found.", my: "ရှာမတွေ့ပါ။" }, fields: {} });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function reportCalls(fetchMock: ReturnType<typeof stubApi>): string[] {
  return fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/finance/reports/"));
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-27T10:00:00+06:30"));
  document.cookie = "csrftoken=test-token";
  setTestUrl("/admin/finance", "?tab=reports");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function flush() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function renderTab(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <ReportsTab />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

/** The form control whose <label> reads `label`. */
function field<T extends HTMLElement>(label: string): T {
  const found = Array.from(host.querySelectorAll("label")).find((el) => el.textContent?.trim() === label);
  if (!found) throw new Error(`No field "${label}"`);
  const control = document.getElementById(found.htmlFor);
  if (!control) throw new Error(`No control for "${label}"`);
  return control as T;
}

/** Sets a select's or input's value the way a user does, so React sees the change. */
async function changeValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
}

function selectedText(select: HTMLSelectElement): string {
  return select.options[select.selectedIndex]?.textContent?.trim() ?? "";
}

function downloadLink(text: string): HTMLAnchorElement | undefined {
  return Array.from(host.querySelectorAll("a")).find((a) => a.textContent?.trim() === text);
}

describe("Reports tab", () => {
  it("opens the income report for this month by default", async () => {
    const fetchMock = stubApi();
    await renderTab();

    expect(reportCalls(fetchMock)).toEqual(["/api/finance/reports/income/?start=2026-12-01&end=2026-12-27"]);
    expect(selectedText(field<HTMLSelectElement>("Report"))).toBe("Income and expense");
    expect(field<HTMLInputElement>("Start date").value).toBe("2026-12-01");
    expect(field<HTMLInputElement>("End date").value).toBe("2026-12-27");
  });

  it("builds the table from Finance's columns, rows and totals", async () => {
    stubApi();
    await renderTab();

    const headers = Array.from(host.querySelectorAll("thead th")).map((th) => th.textContent?.trim());
    expect(headers).toEqual(["Code", "Account", "Income", "Expense"]);
    const rows = Array.from(host.querySelectorAll("tbody tr")).map((tr) =>
      Array.from(tr.querySelectorAll("td")).map((td) => td.textContent?.trim()),
    );
    expect(rows[0]).toEqual(["4040", "Other fee income", "750,000", ""]);
    expect(rows.at(-1)).toEqual(["Total", "", "750,000", "230,000"]);
    expect(host.textContent).toContain("Surplus for these dates");
    expect(host.textContent).toContain("520,000");
  });

  it("switches report and dates through the URL", async () => {
    const fetchMock = stubApi();
    await renderTab();
    expect(host.textContent).not.toContain(en.admin.financeOversight.reports.trialBalanceHint);

    await changeValue(field<HTMLSelectElement>("Report"), "trial-balance");

    expect(window.location.search).toContain("report=trial-balance");
    expect(window.location.search).toContain("tab=reports");
    expect(reportCalls(fetchMock).at(-1)).toBe("/api/finance/reports/trial-balance/?start=2026-12-01&end=2026-12-27");
    expect(selectedText(field<HTMLSelectElement>("Report"))).toBe("Trial balance");
    expect(host.textContent).toContain(en.admin.financeOversight.reports.trialBalanceHint);

    await changeValue(field<HTMLInputElement>("Start date"), "2026-11-01");

    expect(window.location.search).toContain("start=2026-11-01");
    expect(reportCalls(fetchMock).at(-1)).toBe("/api/finance/reports/trial-balance/?start=2026-11-01&end=2026-12-27");
    expect(field<HTMLInputElement>("Start date").value).toBe("2026-11-01");
  });

  it("keeps the Approvals tab's keys when the report or dates change", async () => {
    setTestUrl("/admin/finance", "?tab=reports&kind=refund&page=2");
    stubApi();
    await renderTab();

    await changeValue(field<HTMLSelectElement>("Report"), "budget");
    await changeValue(field<HTMLInputElement>("End date"), "2026-12-20");

    const params = new URLSearchParams(window.location.search);
    expect(Object.fromEntries(params)).toEqual({
      tab: "reports",
      kind: "refund",
      page: "2",
      report: "budget",
      end: "2026-12-20",
    });
  });

  it("does not ask Finance when the end date is before the start date", async () => {
    setTestUrl("/admin/finance", "?tab=reports&start=2026-12-20&end=2026-12-10");
    const fetchMock = stubApi();
    await renderTab();

    const end = field<HTMLInputElement>("End date");
    expect(end.getAttribute("aria-invalid")).toBe("true");
    const describedBy = end.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)?.textContent).toBe("The end date is before the start date.");
    expect(reportCalls(fetchMock)).toEqual([]);
    expect(downloadLink("Download Excel")).toBeUndefined();
  });

  it("links Download Excel to the file in the current language", async () => {
    stubApi();
    await renderTab("my");

    const link = downloadLink(my.admin.financeOversight.reports.download);
    expect(link).toBeDefined();
    expect(link!.getAttribute("href")).toBe(
      "/api/finance/reports/income/?start=2026-12-01&end=2026-12-27&file=xlsx&lang=my",
    );
    expect(link!.hasAttribute("download")).toBe(true);
  });

  it("shows Finance's message when the report fails", async () => {
    stubApi(() =>
      json(400, {
        message: { en: "The end date is before the start date.", my: "ပြီးဆုံးရက်သည် စတင်ရက်မတိုင်မီ ဖြစ်နေပါသည်။" },
        fields: {},
      }),
    );
    await renderTab();

    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("The end date is before the start date.");
    expect(Array.from(alert!.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Try again")).toBe(
      true,
    );
  });

  it("hides Download Excel while the report failed and nothing is shown", async () => {
    stubApi(() => json(500, { message: { en: "Server error.", my: "ဆာဗာ အမှား။" }, fields: {} }));
    await renderTab();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Server error.");
    expect(downloadLink("Download Excel")).toBeUndefined();
  });

  it("shows an empty state for dates with no records", async () => {
    stubApi(() => json(200, { ...income, rows: [], totals: {}, summary: undefined }));
    await renderTab();

    expect(host.textContent).toContain("Nothing was recorded in these dates.");
    expect(host.querySelector("table")).toBeNull();
    expect(downloadLink("Download Excel")).toBeDefined();
  });
});
