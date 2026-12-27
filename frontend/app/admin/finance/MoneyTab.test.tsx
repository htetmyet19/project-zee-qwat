// The Money tab, driven with a real QueryClient and a fetch that answers by
// path: the totals, the balance per payment method, the budget in force today,
// the over-budget lines, Burmese, and the load error.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { FinanceDashboard } from "@/types/finance-oversight";

import { MoneyTab } from "./MoneyTab";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/finance"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dashboard: FinanceDashboard = {
  today: "2026-12-27",
  spent: 680000,
  money: 19450000,
  accounts: [
    { en: "Cash office", my: "ငွေသားကောင်တာ", kind: "cash", balance: 1150000 },
    { en: "School bank account", my: "ကျောင်းဘဏ်စာရင်း", kind: "bank", balance: 18000000 },
    { en: "KBZPay", my: "KBZPay", kind: "wallet", balance: 300000 },
  ],
  trend: [],
  to_pay: 2,
  over_budget: [],
  budget: { planned: 8600000, used: 5000000 },
};

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/** Answers GET dashboard/ with `answer`; anything else is a 404. */
function stubApi(answer: () => Promise<Response>) {
  const fetchMock = vi.fn((url: string) => {
    const path = url.split("?")[0];
    if (path === "/api/finance/dashboard/") return answer();
    return json(404, { message: { en: "Not found.", my: "ရှာမတွေ့ပါ။" }, fields: {} });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  setTestUrl("/admin/finance", "?tab=money");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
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
          <MoneyTab />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

/** Each StatCard's label and value. */
function statPairs(): [string, string][] {
  return Array.from(host.querySelectorAll("dl")).map((dl) => [
    dl.querySelector("dt")?.textContent?.trim() ?? "",
    dl.querySelector("dd")?.textContent?.trim() ?? "",
  ]);
}

/** The body rows of the table under the heading `heading`, as cell texts. */
function tableRows(heading: string): string[][] {
  const h2 = Array.from(host.querySelectorAll("h2")).find((el) => el.textContent?.trim() === heading);
  if (!h2) throw new Error(`No section "${heading}"`);
  const section = h2.closest("section");
  return Array.from(section!.querySelectorAll("tbody tr")).map((tr) =>
    Array.from(tr.querySelectorAll("td")).map((td) => td.textContent?.trim() ?? ""),
  );
}

describe("Money tab", () => {
  it("shows the total, this month's spending and the expenses still to pay", async () => {
    stubApi(() => json(200, dashboard));
    await renderTab();

    expect(statPairs()).toEqual([
      ["Money in all accounts (Ks)", "19,450,000"],
      ["Spent this month (Ks)", "680,000"],
      ["Approved expenses still to pay", "2"],
    ]);
    expect(host.textContent).toContain("Figures for Dec 27, 2026");
  });

  it("lists each active payment method with its balance and the total", async () => {
    stubApi(() => json(200, dashboard));
    await renderTab();

    const rows = tableRows("Balance by payment method");
    expect(rows.slice(0, 3).map((cells) => cells.join(" · "))).toEqual([
      "Cash office · Cash · 1,150,000",
      "School bank account · Bank · 18,000,000",
      "KBZPay · Mobile wallet · 300,000",
    ]);
    expect(rows[3]).toEqual(["Total", "", "19,450,000"]);
    expect(rows).toHaveLength(4);
  });

  it("shows a payment method kind the page doesn't know as Finance sends it", async () => {
    stubApi(() =>
      json(200, {
        ...dashboard,
        accounts: [
          { en: "Card reader", my: "ကတ်စက်", kind: "card", balance: 5000 },
          { en: "Odd", my: "Odd", kind: "toString", balance: 0 },
        ],
      }),
    );
    await renderTab();

    const rows = tableRows("Balance by payment method");
    expect(rows[0]).toEqual(["Card reader", "card", "5,000"]);
    expect(rows[1]).toEqual(["Odd", "toString", "0"]);
  });

  it("shows the budget in force today, planned and used", async () => {
    stubApi(() => json(200, dashboard));
    await renderTab();

    expect(host.textContent).toContain("Budget in force today");
    expect(host.textContent).toContain("Used 5,000,000 of 8,600,000 Ks (58%)");
    expect(host.textContent).toContain(en.admin.financeOversight.money.budget.hint);
  });

  it("says so when no budget covers today and no line is over", async () => {
    stubApi(() => json(200, { ...dashboard, budget: null, over_budget: [] }));
    await renderTab();

    expect(host.textContent).toContain("No approved budget covers today.");
    expect(host.textContent).not.toContain(en.admin.financeOversight.money.budget.hint);
    expect(host.textContent).toContain("No budget line is over.");
  });

  it("lists budget lines that are over", async () => {
    stubApi(() =>
      json(200, {
        ...dashboard,
        over_budget: [
          {
            budget: { en: "School year budget", my: "ပညာသင်နှစ် ဘတ်ဂျက်" },
            category: { id: 4, en: "Repairs and maintenance", my: "ပြုပြင်ထိန်းသိမ်းစရိတ်" },
            over: 50000,
          },
        ],
      }),
    );
    await renderTab();

    expect(tableRows("Budget lines that are over")).toEqual([
      ["School year budget", "Repairs and maintenance", "50,000"],
    ]);
    expect(host.textContent).not.toContain("No budget line is over.");
  });

  it("uses Burmese names and digits in Burmese", async () => {
    stubApi(() => json(200, dashboard));
    await renderTab("my");

    const rows = tableRows(my.admin.financeOversight.money.accounts);
    expect(rows[0][0]).toBe("ငွေသားကောင်တာ");
    expect(rows[0][2]).toBe(new Intl.NumberFormat("my").format(1150000));
  });

  it("offers a retry when the figures can't be loaded", async () => {
    const fetchMock = stubApi(() => json(500, { message: { en: "Server error.", my: "x" }, fields: {} }));
    await renderTab();

    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("We couldn't load Finance");
    const retry = Array.from(alert!.querySelectorAll("button")).find((b) => b.textContent?.trim() === "Try again");
    expect(retry).toBeDefined();

    await act(async () => {
      retry!.click();
    });
    await flush();
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith("/api/finance/dashboard/"))).toHaveLength(2);
  });
});
