// The Finance Oversight page shell, driven with a real QueryClient and a mocked
// fetch: the tabs, the tab in the URL, and the states read from GET approvals/
// (not set up, no access, can't load). Tab contents are tested in their own files.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { FinanceDashboard, FinanceReport } from "@/types/finance-oversight";

import FinanceOversightPage from "./page";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/finance"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const notSetUpBody = {
  message: { en: "Approve the finance settings first.", my: "ဘဏ္ဍာရေးဆက်တင်ကို အရင်အတည်ပြုပါ။" },
  fields: {},
};
const dashboard: FinanceDashboard = {
  today: "2026-12-27",
  spent: 0,
  money: 0,
  accounts: [],
  trend: [],
  to_pay: 0,
  over_budget: [],
  budget: null,
};
const report: FinanceReport = {
  title: { en: "Income and expense", my: "ဝင်ငွေနှင့် စရိတ်" },
  columns: [],
  rows: [],
  totals: {},
};

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/** Answers by path, so these tests keep passing once the real tabs fetch. `approvals` answers GET approvals/. */
function stubApi(approvals: () => Promise<Response> = () => json(200, [])) {
  const fetchMock = vi.fn((url: string) => {
    const path = url.split("?")[0];
    if (path === "/api/finance/approvals/") return approvals();
    if (path === "/api/finance/dashboard/") return json(200, dashboard);
    if (path.startsWith("/api/finance/reports/")) return json(200, report);
    return json(404, { message: { en: "Not found.", my: "ရှာမတွေ့ပါ။" }, fields: {} });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function requested(fetchMock: ReturnType<typeof stubApi>, prefix: string): number {
  return fetchMock.mock.calls.filter(([url]) => url.startsWith(prefix)).length;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  setTestUrl("/admin/finance");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function flush() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function renderPage(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <FinanceOversightPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function tabs(): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]'));
}

function tab(name: string): HTMLElement {
  const found = tabs().find((el) => el.textContent?.trim() === name);
  if (!found) throw new Error(`No tab "${name}"`);
  return found;
}

/** Radix tabs switch on mousedown, not click. */
async function activate(target: HTMLElement) {
  await act(async () => {
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await flush();
}

describe("Finance Oversight page shell", () => {
  it("shows the three tabs with Approvals selected by default", async () => {
    stubApi();
    await renderPage();

    expect(host.querySelector("h1")?.textContent).toBe("Finance");
    expect(tabs().map((el) => el.textContent?.trim())).toEqual(["Approvals", "Money", "Reports"]);
    expect(tab("Approvals").getAttribute("aria-selected")).toBe("true");
    expect(tab("Money").getAttribute("aria-selected")).toBe("false");
  });

  it("opens the tab named in the URL", async () => {
    setTestUrl("/admin/finance", "?tab=reports");
    stubApi();
    await renderPage();

    expect(tab("Reports").getAttribute("aria-selected")).toBe("true");
    expect(tab("Approvals").getAttribute("aria-selected")).toBe("false");
  });

  it("shows the not-set-up state on every tab for a school without Finance", async () => {
    const fetchMock = stubApi(() => json(400, notSetUpBody));
    await renderPage();

    expect(tab("Approvals").getAttribute("aria-selected")).toBe("true");
    expect(host.textContent).toContain("Finance isn't set up for this school yet");
    expect(host.querySelector('[role="alert"]')).toBeNull();

    await activate(tab("Money"));
    expect(tab("Money").getAttribute("aria-selected")).toBe("true");
    expect(window.location.search).toBe("?tab=money");
    expect(host.textContent).toContain("Finance isn't set up for this school yet");
    expect(host.querySelector('[role="alert"]')).toBeNull();

    await activate(tab("Reports"));
    expect(tab("Reports").getAttribute("aria-selected")).toBe("true");
    expect(host.textContent).toContain("Finance isn't set up for this school yet");
    expect(host.querySelector('[role="alert"]')).toBeNull();

    expect(requested(fetchMock, "/api/finance/dashboard/")).toBe(0);
    expect(requested(fetchMock, "/api/finance/reports/")).toBe(0);
  });

  it("shows the not-set-up state in Burmese", async () => {
    stubApi(() => json(400, notSetUpBody));
    await renderPage("my");

    expect(host.textContent).toContain(my.admin.financeOversight.notSetUp.title);
  });

  it("shows a no-access state for a 403", async () => {
    stubApi(() =>
      json(403, { message: { en: "You do not have permission.", my: "ခွင့်ပြုချက် မရှိပါ။" }, fields: {} }),
    );
    await renderPage();

    expect(host.textContent).toContain("You don't have access to Finance oversight");
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector("h1")?.textContent).toBe("Finance");
  });

  it("offers a retry when Finance can't be loaded", async () => {
    const fetchMock = stubApi(() => json(500, { message: { en: "Server error.", my: "x" }, fields: {} }));
    await renderPage();

    expect(host.textContent).toContain("We couldn't load Finance");
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(requested(fetchMock, "/api/finance/approvals/")).toBe(1);

    const retry = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.trim() === "Try again");
    expect(retry).toBeDefined();
    await act(async () => {
      retry!.click();
    });
    await flush();

    expect(requested(fetchMock, "/api/finance/approvals/")).toBe(2);
  });
});
