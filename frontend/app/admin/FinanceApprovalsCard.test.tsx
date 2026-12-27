// The dashboard's Finance approvals card, driven with a real QueryClient and a
// mocked fetch of GET /api/finance/approvals/: the count, the 50-row cap, the
// "need you" line and the states read from the query (not set up, can't load,
// signed out).

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { ApprovalRow } from "@/types/finance-oversight";

import { FinanceApprovalsCard } from "./FinanceApprovalsCard";

vi.mock("next/navigation", async () => (await import("@/test/url-navigation-mock")).createNavigationMock("/admin"));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let nextId = 1;

function row(overrides: Partial<ApprovalRow> = {}): ApprovalRow {
  const id = nextId++;
  return {
    kind: "expense",
    id,
    page: `/finance/expenses/${id}`,
    title: { en: "Expense", my: "စရိတ်" },
    subject: { en: `EXP-${id}`, my: `EXP-${id}` },
    amount: 50000,
    at: "2026-12-20T09:00:00+06:30",
    needs: "manager",
    by: { en: "Ko Accountant", my: "ကိုစာရင်းကိုင်" },
    can_decide: true,
    ...overrides,
  };
}

function rows(count: number, overrides: Partial<ApprovalRow> = {}): ApprovalRow[] {
  return Array.from({ length: count }, () => row(overrides));
}

const notSetUpBody = {
  message: { en: "Approve the finance settings first.", my: "ဘဏ္ဍာရေးဆက်တင်ကို အရင်အတည်ပြုပါ။" },
  fields: {},
};

/** GET approvals/ answers `status` with `body`; anything else is a 404. */
function stubApprovals(status: number, body: unknown) {
  const fetchMock = vi.fn(async (url: string) =>
    url.split("?")[0] === "/api/finance/approvals/"
      ? new Response(JSON.stringify(body), { status })
      : new Response(JSON.stringify({ message: { en: "Not found.", my: "ရှာမတွေ့ပါ။" }, fields: {} }), {
          status: 404,
        }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  setTestUrl("/admin");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function renderCard(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <FinanceApprovalsCard />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function value(): string {
  return host.querySelector("dd")!.textContent ?? "";
}

describe("FinanceApprovalsCard", () => {
  it("counts what the admin can decide and how many need them", async () => {
    const fetchMock = stubApprovals(200, [
      row({ needs: "admin" }),
      row({ needs: "admin", kind: "budget", amount: null }),
      row({ needs: "manager" }),
      row({ needs: "admin", can_decide: false }),
    ]);
    await renderCard();

    expect(fetchMock).toHaveBeenCalledWith("/api/finance/approvals/", expect.anything());
    expect(host.querySelector("dt")!.textContent).toBe("Finance approvals waiting");
    expect(value()).toBe("3");
    expect(host.textContent).toContain("2 need you");
    expect(host.querySelector("a")!.getAttribute("href")).toBe("/admin/finance");
  });

  it("adds a plus when a type reaches Finance's 50-row cap", async () => {
    stubApprovals(200, rows(50));
    await renderCard();
    expect(value()).toBe("50+");

    act(() => root.unmount());
    root = createRoot(host);
    stubApprovals(200, [...rows(50), ...rows(7, { kind: "budget", amount: null })]);
    await renderCard();
    expect(value()).toBe("57+");
  });

  it("omits the need-you line when none need the admin", async () => {
    stubApprovals(200, rows(2, { needs: "manager" }));
    await renderCard();

    expect(value()).toBe("2");
    expect(host.textContent).not.toMatch(/need/i);
  });

  it("shows no number for a school without Finance", async () => {
    stubApprovals(400, notSetUpBody);
    await renderCard();

    expect(value()).toBe("—");
    expect(host.textContent).toContain("Finance isn't set up yet");
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector("a")!.getAttribute("href")).toBe("/admin/finance");
  });

  it("shows no number when approvals can't be loaded", async () => {
    stubApprovals(500, "Server Error");
    await renderCard();

    expect(value()).toBe("—");
    expect(host.textContent).toContain("Couldn't load approvals");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("shows no number when Finance refuses access", async () => {
    stubApprovals(403, { message: { en: "You can't do this.", my: "ဤအရာကို မလုပ်နိုင်ပါ။" }, fields: {} });
    await renderCard();

    expect(value()).toBe("—");
    expect(host.textContent).toContain("Couldn't load approvals");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("shows loading, not an error, when the session has expired", async () => {
    stubApprovals(401, { message: { en: "Please sign in.", my: "ဝင်ပါ။" }, fields: {} });
    await renderCard();

    expect(value()).toBe("Loading…");
    expect(host.textContent).not.toContain("Couldn't load approvals");
  });

  it("uses Burmese digits in Burmese", async () => {
    stubApprovals(200, [row()]);
    await renderCard("my");

    expect(value()).toBe(new Intl.NumberFormat("my").format(1));
    expect(host.querySelector("dt")!.textContent).toBe(my.admin.dashboard.financeCard.label);
  });
});
