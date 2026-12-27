// The Approvals tab of /admin/finance, driven with a real QueryClient and a
// fetch mocked by path: the list, the type filter in the URL, the empty states,
// Finance's 50-row cap, and a decision made from the dialog.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { ApprovalRow, ExpenseDetail } from "@/types/finance-oversight";

import { ApprovalsTab } from "./ApprovalsTab";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/finance"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const expense9 = row("expense", {
  id: 9,
  page: "expenses",
  title: { en: "Expense", my: "စရိတ်" },
  subject: { en: "Repairs and maintenance", my: "ပြုပြင်ထိန်းသိမ်းစရိတ်" },
  amount: 260000,
  at: "2026-12-24T03:30:00Z",
  needs: "admin",
  by: { en: "Ma Su", my: "Ma Su" },
});
const journal3 = row("journal", {
  id: 3,
  page: "ledger",
  title: { en: "Journal entry", my: "စာရင်းသွင်းချက်" },
  subject: { en: "JE-2026-00003", my: "JE-2026-00003" },
  amount: null,
  at: "2026-12-23T03:30:00Z",
  needs: "manager",
  by: { en: "Ko Min", my: "Ko Min" },
});
const refund4 = row("refund", {
  id: 4,
  page: "refunds",
  title: { en: "Refund", my: "ငွေပြန်အမ်း" },
  subject: { en: "Ko Aung", my: "Ko Aung" },
  amount: 20000,
  at: "2026-12-22T03:30:00Z",
});

const expenseDetail: ExpenseDetail = {
  id: 9,
  created_at: "2026-12-24T03:30:00Z",
  status: "submitted",
  approval: {
    kind: "expense",
    by: { en: "Ma Su", my: "Ma Su" },
    at: "2026-12-24T03:30:00Z",
    decided_by: null,
    decided_at: null,
    note: "",
    own: false,
    needs: "admin",
    can_decide: true,
  },
  number: "EXP-2026-00031",
  kind: "expense",
  category: { id: 4, en: "Repairs and maintenance", my: "ပြုပြင်ထိန်းသိမ်းစရိတ်" },
  supplier: { id: 2, en: "Sample Repairs", my: "နမူနာ ပြုပြင်ရေး" },
  date: "2026-12-23",
  description: "Water pipe",
  amount: "260000.00",
  evidence: true,
  event_budget: null,
  over_budget: true,
};

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

type FetchMock = ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;

/** Answers by path. `rows` answers GET approvals/; a decision removes its row from the next list. */
function stubApi(initialRows: ApprovalRow[]): FetchMock {
  let rows = initialRows;
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const path = url.split("?")[0];
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "GET" && path === "/api/finance/approvals/") return json(200, rows);
    if (method === "GET" && path === "/api/finance/expenses/9/") return json(200, expenseDetail);
    const decided = path.match(/^\/api\/finance\/approvals\/([a-z_-]+)\/(\d+)\/(approve|reject)\/$/);
    if (method === "POST" && decided) {
      rows = rows.filter((item) => !(item.kind === decided[1] && item.id === Number(decided[2])));
      return json(200, { id: Number(decided[2]), status: decided[3] === "approve" ? "approved" : "rejected" });
    }
    return json(404, { message: { en: "Not found.", my: "ရှာမတွေ့ပါ။" }, fields: {} });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function calls(fetchMock: FetchMock, path: string, method = "GET") {
  return fetchMock.mock.calls.filter(
    ([url, init]) => url.split("?")[0] === path && (init?.method ?? "GET").toUpperCase() === method,
  );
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
  vi.unstubAllGlobals();
});

async function flush() {
  for (let i = 0; i < 8; i++) {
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
          <ApprovalsTab />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function bodyRows(): HTMLTableRowElement[] {
  return Array.from(host.querySelectorAll<HTMLTableRowElement>("tbody tr"));
}

function typeSelect(): HTMLSelectElement {
  const select = host.querySelector<HTMLSelectElement>("select");
  if (!select) throw new Error("No Type select");
  return select;
}

function button(name: string, scope: ParentNode = document.body): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll<HTMLButtonElement>("button")).find(
    (el) => el.textContent?.trim() === name,
  );
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

describe("Finance approvals tab", () => {
  it("lists waiting requests newest first with type, subject, amount, asker and a Needs you badge", async () => {
    stubApi([expense9, journal3]);
    await renderTab();

    const rows = bodyRows();
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("Expense · Repairs and maintenance");
    expect(rows[0].textContent).toContain("260,000");
    expect(rows[0].textContent).toContain("Ma Su");
    expect(rows[0].textContent).toContain("Needs you");
    expect(rows[1].textContent).toContain("Journal entry · JE-2026-00003");
    expect(rows[1].textContent).not.toContain("Needs you");
    expect(rows[1].textContent).toContain("—");
  });

  it("filters by type, including a type the page doesn't know", async () => {
    stubApi([expense9, journal3, refund4]);
    await renderTab();

    const select = typeSelect();
    expect(host.querySelector(`label[for="${select.id}"]`)?.textContent).toBe("Type");
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
      "All types",
      "Expense",
      "Journal entry",
      "Refund",
    ]);

    await act(async () => {
      select.value = "refund";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();

    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0].textContent).toContain("Refund · Ko Aung");
    expect(window.location.search).toContain("kind=refund");
    expect(typeSelect().value).toBe("refund");
  });

  it("shows Burmese values and Burmese digits in Burmese", async () => {
    stubApi([expense9]);
    await renderTab("my");

    const first = bodyRows()[0];
    expect(first.textContent).toContain("ပြုပြင်ထိန်းသိမ်းစရိတ်");
    expect(first.textContent).toContain(new Intl.NumberFormat("my").format(260000));
    expect(first.textContent).toContain(my.admin.financeOversight.approvals.needsYou);
  });

  it("shows an empty state when nothing is waiting", async () => {
    stubApi([]);
    await renderTab();

    expect(host.textContent).toContain("Nothing is waiting for a decision");
    expect(host.textContent).toContain("New requests from the Finance office appear here.");
  });

  it("offers all types again when a filter matches nothing", async () => {
    setTestUrl("/admin/finance", "?kind=budget");
    stubApi([expense9, journal3]);
    await renderTab();

    expect(host.textContent).toContain("Nothing of this type is waiting.");
    await act(async () => {
      button("Show all types", host).click();
    });
    await flush();

    expect(bodyRows()).toHaveLength(2);
    expect(window.location.search).not.toContain("kind");
  });

  it("names a known type with nothing waiting in the UI language, not by its raw kind", async () => {
    setTestUrl("/admin/finance", "?kind=budget");
    stubApi([expense9, journal3]);
    await renderTab("my");

    const selected = typeSelect().options[typeSelect().selectedIndex];
    expect(typeSelect().value).toBe("budget");
    expect(selected.textContent).toBe(my.admin.financeOversight.approvals.kinds.budget);
    expect(selected.textContent).not.toBe("budget");

    act(() => root.unmount());
    root = createRoot(host);
    await renderTab("en");
    expect(typeSelect().options[typeSelect().selectedIndex].textContent).toBe("Budget");
  });

  it("notes Finance's 50-row cap", async () => {
    stubApi(Array.from({ length: 50 }, (_, i) => ({ ...expense9, id: 100 + i })));
    await renderTab();

    expect(host.textContent).toContain(en.admin.financeOversight.approvals.capped);
  });

  it("does not note the cap below 50 of a type", async () => {
    stubApi([expense9, journal3]);
    await renderTab();

    expect(host.textContent).not.toContain(en.admin.financeOversight.approvals.capped);
  });

  it("approving from the dialog refreshes the list and announces it", async () => {
    const fetchMock = stubApi([expense9, journal3]);
    await renderTab();
    expect(calls(fetchMock, "/api/finance/approvals/")).toHaveLength(1);

    await act(async () => {
      bodyRows()[0].click();
    });
    await flush();

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(calls(fetchMock, "/api/finance/expenses/9/")).toHaveLength(1);
    const approve = button("Approve", dialog!);
    expect(approve.disabled).toBe(false);

    await act(async () => {
      approve.click();
    });
    await flush();

    const posts = calls(fetchMock, "/api/finance/approvals/expense/9/approve/", "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0][1]?.body).toBe(JSON.stringify({ note: "" }));

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const statuses = Array.from(host.querySelectorAll('[role="status"]')).map((el) => el.textContent);
    expect(statuses).toContain("Approved: Expense · Repairs and maintenance.");
    expect(calls(fetchMock, "/api/finance/approvals/").length).toBeGreaterThanOrEqual(2);
    expect(bodyRows()).toHaveLength(1);
    expect(document.activeElement).toBe(typeSelect());
  });
});
