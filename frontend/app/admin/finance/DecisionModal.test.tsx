// The decision dialog of /admin/finance: the row's facts, each known kind's
// details from Finance, a kind Admin doesn't know, approve / reject with the
// reason rule, Finance's errors, the double-press guard and who may decide.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { useFinanceApprovals } from "@/services/finance-oversight";
import { setTestUrl } from "@/test/url-navigation-mock";
import type {
  ApprovalInfo,
  ApprovalRow,
  BudgetDetail,
  ExpenseDetail,
  JournalDetail,
  ReconciliationDetail,
  SettingsDetail,
} from "@/types/finance-oversight";

import { DecisionModal } from "./DecisionModal";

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

const expenseRow = row("expense", {
  id: 9,
  page: "expenses",
  title: { en: "Expense", my: "စရိတ်" },
  subject: { en: "Repairs and maintenance", my: "ပြုပြင်ထိန်းသိမ်းစရိတ်" },
  amount: 260000,
  needs: "admin",
  by: { en: "Ma Su", my: "Ma Su" },
});

const approval = (over: Partial<ApprovalInfo> = {}): ApprovalInfo => ({
  kind: "expense",
  by: { en: "Ma Su", my: "Ma Su" },
  at: "2026-12-24T03:30:00Z",
  decided_by: null,
  decided_at: null,
  note: "",
  own: false,
  needs: "admin",
  can_decide: true,
  ...over,
});

const base = { created_at: "2026-12-24T03:30:00Z", status: "submitted" };

const expenseDetail: ExpenseDetail = {
  ...base,
  id: 9,
  approval: approval(),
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

const budgetRow = row("budget", {
  id: 5,
  title: { en: "Budget", my: "ဘတ်ဂျက်" },
  subject: { en: "Sports day", my: "အားကစားပွဲ" },
  needs: "admin",
});
const budgetDetail: BudgetDetail = {
  ...base,
  id: 5,
  approval: approval({ kind: "budget" }),
  name_en: "Sports day",
  name_my: "အားကစားပွဲ",
  kind: "event",
  start: "2090-01-01",
  end: "2090-01-31",
  revises: null,
  lines: [
    { id: 1, category: { id: 4, en: "Repairs and maintenance", my: "ပြုပြင်ထိန်းသိမ်းစရိတ်" }, amount: "50000.00" },
    { id: 2, category: { id: 5, en: "Prizes", my: "ဆုများ" }, amount: "30000.00" },
  ],
};

const reconciliationRow = row("reconciliation", {
  id: 6,
  title: { en: "Cash or bank closing", my: "ငွေစာရင်းပိတ်ခြင်း" },
  subject: { en: "Cash office", my: "ငွေသားရုံး" },
});
const reconciliationDetail: ReconciliationDetail = {
  ...base,
  id: 6,
  approval: approval({ kind: "reconciliation", needs: "manager" }),
  account: { id: 1, en: "Cash office", my: "ငွေသားရုံး" },
  date: "2026-12-26",
  counted: "99000.00",
  expected: "100000.00",
  difference: "-1000.00",
  note: "",
};

const journalRow = row("journal", {
  id: 3,
  title: { en: "Journal entry", my: "စာရင်းသွင်းချက်" },
  subject: { en: "JE-2026-00003", my: "JE-2026-00003" },
});
const journalDetail: JournalDetail = {
  ...base,
  id: 3,
  approval: approval({ kind: "journal", needs: "manager" }),
  number: "JE-2026-00003",
  date: "2026-12-20",
  memo: "Move cash to the bank",
  lines: [
    { id: 1, account: { id: 7, code: "1000", en: "Cash office", my: "ငွေသားရုံး" }, debit: "5000.00", credit: "0.00" },
    { id: 2, account: { id: 8, code: "1100", en: "Bank", my: "ဘဏ်" }, debit: "0.00", credit: "5000.00" },
  ],
};

const settingsRow = row("settings", {
  id: 1,
  title: { en: "Finance settings", my: "ဘဏ္ဍာရေးဆက်တင်" },
  subject: { en: "Finance settings", my: "ဘဏ္ဍာရေးဆက်တင်" },
  needs: "admin",
});
const settingsDetail: SettingsDetail = {
  ...base,
  id: 1,
  approval: approval({ kind: "settings" }),
  effective_from: "2026-01-01",
  rounding: 50,
  invoice_prefix: "INV",
  receipt_prefix: "RCT",
  expense_limit: "500000.00",
  refund_limit: "100000.00",
  discount_amount_limit: "20000.00",
  discount_percent_limit: "10.00",
};

const refundRow = row("refund", {
  id: 3,
  page: "refunds",
  title: { en: "Refund", my: "ငွေပြန်အမ်း" },
  subject: { en: "Ko Aung", my: "Ko Aung" },
  amount: 20000,
  needs: "admin",
});

const alreadyBody = {
  message: { en: "This was already decided.", my: "ဤအရာကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။" },
  fields: {},
};

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

type Handler = (url: string, init?: RequestInit) => Promise<Response> | undefined;
type FetchMock = ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;

const details: Record<string, unknown> = {
  "/api/finance/expenses/9/": expenseDetail,
  "/api/finance/budgets/5/": budgetDetail,
  "/api/finance/reconciliations/6/": reconciliationDetail,
  "/api/finance/journals/3/": journalDetail,
  "/api/finance/settings/1/": settingsDetail,
};

/** Answers by path; `handle` may answer first (return undefined to fall through). */
function stubApi(handle: Handler = () => undefined): FetchMock {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const own = handle(url, init);
    if (own) return own;
    const path = url.split("?")[0];
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "GET" && path === "/api/finance/approvals/") return json(200, []);
    if (method === "GET" && Object.hasOwn(details, path)) return json(200, details[path]);
    if (method === "POST" && /\/(approve|reject)\/$/.test(path)) return json(200, { id: 1, status: "approved" });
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

function posts(fetchMock: FetchMock) {
  return fetchMock.mock.calls.filter(([, init]) => (init?.method ?? "GET").toUpperCase() === "POST");
}

/** The Approvals tab observes the list; the dialog's decision refreshes it. */
function ListObserver() {
  useFinanceApprovals();
  return null;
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

async function renderModal(target: ApprovalRow, locale: "en" | "my" = "en") {
  const onOpenChange = vi.fn();
  const onDecided = vi.fn();
  const returnFocusTo = createRef<HTMLElement>();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <ListObserver />
          <DecisionModal row={target} onOpenChange={onOpenChange} onDecided={onDecided} returnFocusTo={returnFocusTo} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return { onOpenChange, onDecided };
}

/** A fresh root, for a second render inside one test. */
async function remount() {
  act(() => root.unmount());
  root = createRoot(host);
}

function dialog(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!found) throw new Error("No dialog");
  return found;
}

function findButton(name: string): HTMLButtonElement | undefined {
  return Array.from(dialog().querySelectorAll<HTMLButtonElement>("button")).find(
    (el) => el.textContent?.trim() === name,
  );
}

function button(name: string): HTMLButtonElement {
  const found = findButton(name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

async function typeInto(field: HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function textarea(): HTMLTextAreaElement {
  const found = dialog().querySelector<HTMLTextAreaElement>("textarea");
  if (!found) throw new Error("No textarea");
  return found;
}

describe("Finance decision dialog", () => {
  it("shows the expense facts and a link to the receipt", async () => {
    stubApi();
    await renderModal(expenseRow);

    const text = dialog().textContent;
    expect(text).toContain("Expense · Repairs and maintenance");
    expect(text).toContain("EXP-2026-00031");
    expect(text).toContain("Sample Repairs");
    expect(text).toContain("Dec 23, 2026");
    expect(text).toContain("Water pipe");
    expect(text).toContain("260,000 Ks");
    expect(text).toContain("More than the budget");
    expect(text).toContain("Needs you");
    const link = Array.from(dialog().querySelectorAll("a")).find(
      (el) => el.textContent?.trim() === "Open the receipt or bill",
    );
    expect(link?.getAttribute("href")).toBe("/api/finance/files/expense/9/");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("shows a budget's name, type, dates, lines and total", async () => {
    stubApi();
    await renderModal(budgetRow);

    const text = dialog().textContent;
    expect(text).toContain("Sports day");
    expect(text).toContain("Event");
    expect(text).toContain("Jan 1, 2090 – Jan 31, 2090");
    expect(text).toContain("Prizes");
    expect(text).toContain("50,000");
    expect(text).toContain("30,000");
    expect(text).toContain("Total planned");
    expect(text).toContain("80,000");
    // A budget has no amount on its row.
    expect(text).toContain("—");
  });

  it("shows the facts of cash closings, journal entries and settings", async () => {
    stubApi();
    await renderModal(reconciliationRow);
    expect(dialog().textContent).toContain("Counted");
    expect(dialog().textContent).toContain("99,000 Ks");
    expect(dialog().textContent).toContain("Difference");
    expect(dialog().textContent).toContain("-1,000 Ks");

    await remount();
    await renderModal(journalRow);
    const journalRows = Array.from(dialog().querySelectorAll("tbody tr"));
    expect(journalRows[0].textContent).toContain("1000 Cash office");
    const cells = Array.from(journalRows[0].querySelectorAll("td")).map((cell) => cell.textContent);
    expect(cells).toEqual(["1000 Cash office", "5,000", ""]);
    expect(dialog().textContent).toContain("Move cash to the bank");

    await remount();
    await renderModal(settingsRow);
    expect(dialog().textContent).toContain("Expense limit");
    expect(dialog().textContent).toContain("500,000 Ks");
    expect(dialog().textContent).toContain("INV");
  });

  it("keeps Approve disabled until the details load", async () => {
    stubApi((url) => (url === "/api/finance/expenses/9/" ? new Promise<Response>(() => {}) : undefined));
    await renderModal(expenseRow);

    expect(button("Approve").disabled).toBe(true);
    expect(button("Reject").disabled).toBe(false);
  });

  it("offers a retry when the details can't be loaded, and keeps Approve disabled", async () => {
    let fail = true;
    const fetchMock = stubApi((url) =>
      url === "/api/finance/expenses/9/" && fail ? json(500, "<html>Server error</html>") : undefined,
    );
    await renderModal(expenseRow);

    expect(dialog().textContent).toContain(en.admin.financeOversight.decision.detailError);
    expect(button("Approve").disabled).toBe(true);
    expect(button("Reject").disabled).toBe(false);

    fail = false;
    await click(button("Try again"));
    expect(calls(fetchMock, "/api/finance/expenses/9/")).toHaveLength(2);
    expect(dialog().textContent).toContain("EXP-2026-00031");
    expect(button("Approve").disabled).toBe(false);
  });

  it("lets the admin decide a type it doesn't know, from the row's facts", async () => {
    const fetchMock = stubApi();
    const { onDecided, onOpenChange } = await renderModal(refundRow);

    expect(fetchMock.mock.calls.every(([url]) => url === "/api/finance/approvals/")).toBe(true);
    const text = dialog().textContent;
    expect(text).toContain("Refund");
    expect(text).toContain("Ko Aung");
    expect(text).toContain("20,000 Ks");
    expect(text).toContain("More details for this type come in a later update.");

    await click(button("Approve"));

    expect(calls(fetchMock, "/api/finance/approvals/refund/3/approve/", "POST")).toHaveLength(1);
    expect(onDecided).toHaveBeenCalledWith({ decision: "approve", label: "Refund · Ko Aung" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("requires a reason to reject and sends it trimmed", async () => {
    const fetchMock = stubApi();
    const { onDecided } = await renderModal(expenseRow);

    await click(button("Reject"));
    expect(dialog().textContent).toContain("Reject Expense · Repairs and maintenance");
    expect(dialog().textContent).toContain("The Finance office sees this reason.");
    expect(document.activeElement).toBe(textarea());
    await click(button("Reject request"));

    expect(dialog().textContent).toContain("Write the reason for rejecting.");
    expect(textarea().getAttribute("aria-invalid")).toBe("true");
    expect(posts(fetchMock)).toHaveLength(0);

    await typeInto(textarea(), " Over budget ");
    await click(button("Reject request"));

    const sent = calls(fetchMock, "/api/finance/approvals/expense/9/reject/", "POST");
    expect(sent).toHaveLength(1);
    expect(sent[0][1]?.body).toBe(JSON.stringify({ note: "Over budget" }));
    expect(onDecided).toHaveBeenCalledWith({ decision: "reject", label: "Expense · Repairs and maintenance" });
  });

  it("goes back from rejecting to the review", async () => {
    stubApi();
    await renderModal(expenseRow);

    await click(button("Reject"));
    await click(button("Back"));

    expect(findButton("Approve")).toBeDefined();
    expect(findButton("Reject request")).toBeUndefined();
  });

  it("shows Finance's message in the current language and refreshes when the decision fails", async () => {
    const fetchMock = stubApi((url, init) => (init?.method === "POST" ? json(400, alreadyBody) : undefined));
    const { onDecided, onOpenChange } = await renderModal(expenseRow, "my");
    expect(calls(fetchMock, "/api/finance/approvals/")).toHaveLength(1);

    await click(button(my.admin.financeOversight.decision.approve));

    expect(calls(fetchMock, "/api/finance/approvals/expense/9/approve/", "POST")).toHaveLength(1);
    expect(dialog().textContent).toContain("ဤအရာကို ဆုံးဖြတ်ပြီးသား ဖြစ်ပါသည်။");
    expect(dialog().textContent).not.toContain("This was already decided.");
    expect(onDecided).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(calls(fetchMock, "/api/finance/approvals/")).toHaveLength(2);
  });

  it("keeps Finance's message on screen when the refreshed details say it was decided elsewhere", async () => {
    let decidedElsewhere = false;
    stubApi((url, init) => {
      if (init?.method === "POST") {
        decidedElsewhere = true;
        return json(400, alreadyBody);
      }
      if (url === "/api/finance/expenses/9/" && decidedElsewhere) {
        return json(200, { ...expenseDetail, status: "approved" });
      }
      return undefined;
    });
    await renderModal(expenseRow);

    await click(button("Approve"));

    expect(dialog().textContent).toContain("This was already decided.");
    expect(dialog().textContent).toContain("This request was already decided.");
    expect(findButton("Approve")).toBeUndefined();
  });

  it("falls back to the generic error for a body without Finance's message", async () => {
    stubApi((url, init) => (init?.method === "POST" ? json(502, "<html>Bad gateway</html>") : undefined));
    await renderModal(expenseRow);

    await click(button("Approve"));

    expect(dialog().textContent).toContain(en.admin.financeOversight.genericError);
  });

  it("shows a field error from Finance on the note", async () => {
    stubApi((url, init) =>
      init?.method === "POST"
        ? json(400, {
            message: { en: "Check the form.", my: "ဖောင်ကို စစ်ပါ။" },
            fields: { note: { en: "Use 250 characters or fewer, please.", my: "စာလုံး ၂၅၀ ထက် မပိုပါစေနှင့်။" } },
          })
        : undefined,
    );
    await renderModal(expenseRow);

    await typeInto(textarea(), "Fine");
    await click(button("Approve"));

    const field = textarea();
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const describedBy = field.getAttribute("aria-describedby") ?? "";
    const messages = describedBy
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    expect(messages).toContain("Use 250 characters or fewer, please.");
  });

  it("sends one request when Approve is pressed twice", async () => {
    const held = () => new Promise<Response>(() => {});
    let fetchMock = stubApi((url, init) => (init?.method === "POST" ? held() : undefined));
    await renderModal(expenseRow);

    const approve = button("Approve");
    await act(async () => {
      approve.click();
      approve.click();
    });
    await flush();

    expect(posts(fetchMock)).toHaveLength(1);
    expect(calls(fetchMock, "/api/finance/approvals/expense/9/approve/", "POST")).toHaveLength(1);
    expect(approve.textContent?.trim()).toBe("Sending…");
    expect(approve.disabled).toBe(true);
    expect(button("Reject").disabled).toBe(true);

    await remount();
    fetchMock = stubApi((url, init) => (init?.method === "POST" ? held() : undefined));
    await renderModal(expenseRow);
    await click(button("Reject"));
    await typeInto(textarea(), "Over budget");

    const confirm = button("Reject request");
    await act(async () => {
      confirm.click();
      confirm.click();
    });
    await flush();

    expect(posts(fetchMock)).toHaveLength(1);
    expect(calls(fetchMock, "/api/finance/approvals/expense/9/reject/", "POST")).toHaveLength(1);
    expect(confirm.textContent?.trim()).toBe("Sending…");
    expect(confirm.disabled).toBe(true);
  });

  it("hides the buttons when the details say it was already decided", async () => {
    stubApi((url) =>
      url === "/api/finance/expenses/9/" ? json(200, { ...expenseDetail, status: "approved" }) : undefined,
    );
    await renderModal(expenseRow);

    expect(dialog().textContent).toContain("This request was already decided.");
    expect(findButton("Approve")).toBeUndefined();
    expect(findButton("Reject")).toBeUndefined();
  });

  it("hides the buttons when the admin can't decide it", async () => {
    stubApi();
    await renderModal({ ...expenseRow, can_decide: false });

    expect(dialog().textContent).toContain("You can't decide this request. Another approver has to.");
    expect(findButton("Approve")).toBeUndefined();
    expect(findButton("Reject")).toBeUndefined();
  });

  it("hides the buttons when the details say another approver must decide", async () => {
    stubApi((url) =>
      url === "/api/finance/expenses/9/"
        ? json(200, { ...expenseDetail, approval: approval({ can_decide: false }) })
        : undefined,
    );
    await renderModal(expenseRow);

    expect(dialog().textContent).toContain("You can't decide this request. Another approver has to.");
    expect(findButton("Approve")).toBeUndefined();
  });
});
