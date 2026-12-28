import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { DashboardSummary, Me } from "@/types/api";

import AdminDashboardPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const me: Me = {
  id: 1,
  email: "admin@demo.test",
  full_name: "Daw Admin",
  role: "school_admin",
  preferred_language: "en",
  school: { id: 1, name: "Demo School", name_my: "ဒီမို ကျောင်း" },
};

const summary: DashboardSummary = { students: 12, teachers: 4, staff: 2 };

/**
 * `/api/auth/me/` answers `meBody` (`me` by default) and Finance's approvals
 * `[]`; the summary answers `status` with `body`.
 */
function mockApi(status: number, body: unknown, meBody: Me = me) {
  const fetchMock = vi.fn(async (path: string) => {
    if (path === "/api/auth/me/") return new Response(JSON.stringify(meBody), { status: 200 });
    if (path === "/api/finance/approvals/") return new Response(JSON.stringify([]), { status: 200 });
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function renderPage({ settle = true, locale = "en" }: { settle?: boolean; locale?: "en" | "my" } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "my" ? my : en} timeZone="Asia/Yangon">
          <AdminDashboardPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  if (settle) await flush();
  return queryClient;
}

async function flush() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function cards() {
  return Array.from(host.querySelectorAll("dt"), (dt) => [dt.textContent, dt.nextElementSibling!.textContent]);
}

describe("Admin dashboard", () => {
  it("shows the school's student, teacher and staff counts above the welcome", async () => {
    const fetchMock = mockApi(200, summary);
    await renderPage();

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/dashboard/summary/", expect.anything());
    expect(cards()).toEqual([
      ["Total students", "12"],
      ["Total teachers", "4"],
      ["Total staff", "2"],
      ["Finance approvals waiting", "0"],
    ]);
    expect(host.querySelector("h1")!.textContent).toBe("Welcome, Daw Admin");
    expect(host.textContent).toContain("Demo School");
    const firstCard = host.querySelector("dl")!;
    expect(firstCard.compareDocumentPosition(host.querySelector("h1")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the school's Burmese name in Burmese", async () => {
    mockApi(200, summary);
    await renderPage({ locale: "my" });

    expect(host.textContent).toContain("ဒီမို ကျောင်း");
    expect(host.textContent).not.toContain("Demo School");
  });

  it("falls back to the English school name when the Burmese one is blank", async () => {
    mockApi(200, summary, { ...me, school: { id: 1, name: "Demo School", name_my: "" } });
    await renderPage({ locale: "my" });

    expect(host.textContent).toContain("Demo School");
  });

  it("shows loading cards until the counts arrive", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    await renderPage({ settle: false });

    expect(cards()).toEqual([
      ["Total students", "Loading…"],
      ["Total teachers", "Loading…"],
      ["Total staff", "Loading…"],
      ["Finance approvals waiting", "Loading…"],
    ]);
  });

  it("shows a no-access state instead of the counts for a 403", async () => {
    mockApi(403, { detail: "You do not have permission to perform this action." });
    await renderPage();

    expect(host.querySelector('[role="alert"]')!.textContent).toContain("You don't have access to the school summary");
    expect(host.querySelector("dt")).toBeNull();
    expect(host.querySelector("h1")!.textContent).toBe("Welcome, Daw Admin");
  });

  it("offers a retry when the counts can't be loaded", async () => {
    mockApi(500, "Server Error");
    await renderPage();

    expect(host.querySelector('[role="alert"]')!.textContent).toContain("We couldn't load the school summary");
    expect(host.textContent).toContain("Try again");
  });

  it("keeps showing the counts when a background refresh fails", async () => {
    mockApi(200, summary);
    const queryClient = await renderPage();
    mockApi(500, "Server Error");
    await act(async () => {
      await queryClient.refetchQueries();
    });
    await flush();

    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(cards()[0]).toEqual(["Total students", "12"]);
  });
});
