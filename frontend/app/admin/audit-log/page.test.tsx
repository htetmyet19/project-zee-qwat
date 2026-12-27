import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { AuditLog, Paginated } from "@/types/api";

import AuditLogPage from "./page";

let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/audit-log",
  useSearchParams: () => new URLSearchParams(search),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const created: AuditLog = {
  id: 2,
  action: "user.created",
  target_type: "user",
  target_id: "7",
  // Renamed since: the API's current name wins over the one in the changes.
  target_name: "Aye Aye Maung",
  changes: { full_name: [null, "Aye Aye"], role: [null, "student"] },
  ip_address: "127.0.0.1",
  created_at: "2026-12-26T10:00:00Z",
  actor: { id: 1, full_name: "Daw Admin" },
};

const deactivated: AuditLog = {
  id: 1,
  action: "user.deactivated",
  target_type: "user",
  target_id: "9",
  target_name: null,
  changes: {},
  ip_address: null,
  created_at: "2026-12-25T10:00:00Z",
  actor: null,
};

function page(results: AuditLog[], count = results.length): Paginated<AuditLog> {
  return { count, next: null, previous: null, results };
}

function respond(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  search = "";
  // The browser is on this page (useUrlFilters writes only while it is).
  window.history.replaceState(null, "", "/admin/audit-log");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function renderPage(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <AuditLogPage />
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

function rows() {
  return Array.from(host.querySelectorAll("tbody tr"), (tr) => Array.from(tr.querySelectorAll("td"), (td) => td.textContent));
}

describe("Audit log page", () => {
  it("lists entries with translated actions, the target and the changes", async () => {
    const fetchMock = respond(200, page([created, deactivated]));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/audit-logs/", expect.anything());
    expect(host.querySelector("h1")!.textContent).toBe("Audit log");
    const [first, second] = rows();
    expect(first.slice(1)).toEqual([
      "Daw Admin",
      "User created",
      "Aye Aye Maung",
      "Full name: — → Aye Aye; Role: — → Student",
    ]);
    expect(first[0]).toContain("2026");
    expect(second.slice(1)).toEqual(["—", "Account deactivated", "User #9", "—"]);
    expect(host.querySelector('tbody a[href="/admin/users/7"]')!.textContent).toBe("Aye Aye Maung");
    expect(host.querySelector('tbody a[href="/admin/users/9"]')).not.toBeNull();
    expect(host.querySelector('a[href="/admin/users"]')).not.toBeNull();
    expect(host.textContent).toContain("1–2 of 2");
  });

  it("gives long change text its full value as a tooltip", async () => {
    vi.stubGlobal("fetch", respond(200, page([created])));
    await renderPage();
    const changes = host.querySelector("tbody tr td:last-child [title]")!;
    expect(changes.getAttribute("title")).toBe("Full name: — → Aye Aye; Role: — → Student");
  });

  it("sends the action filter and page from the URL, and ignores unknown actions", async () => {
    search = "action=user.role_changed&page=3";
    const fetchMock = respond(200, page([], 41));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/audit-logs/?action=user.role_changed&page=3", expect.anything());

    act(() => root.unmount());
    root = createRoot(host);
    search = "action=all";
    const unfiltered = respond(200, page([]));
    vi.stubGlobal("fetch", unfiltered);
    await renderPage();
    expect(unfiltered).toHaveBeenCalledWith("/api/admin/audit-logs/", expect.anything());
    expect(host.textContent).toContain("No activity yet");
  });

  it("offers to clear the action filter when nothing matches", async () => {
    search = "action=user.password_reset&page=2";
    vi.stubGlobal("fetch", respond(200, page([])));
    await renderPage();

    const replaceState = vi.spyOn(window.history, "replaceState");
    const clear = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Clear filter")!;
    act(() => clear.click());
    expect(replaceState).toHaveBeenCalledWith(null, "", "/admin/audit-log");
  });

  it("shows a no-access state for a signed-in user who isn't a school admin (403)", async () => {
    vi.stubGlobal("fetch", respond(403, { detail: "You do not have permission to perform this action." }));
    await renderPage();

    expect(host.querySelector('[role="alert"]')!.textContent).toContain("You don't have access to the audit log");
    expect(host.querySelector("table")).toBeNull();
  });

  it("offers a retry when the log can't be loaded", async () => {
    vi.stubGlobal("fetch", respond(500, "Server Error"));
    await renderPage();

    expect(host.querySelector('[role="alert"]')!.textContent).toContain("We couldn't load the audit log");
    expect(host.textContent).toContain("Try again");
  });

  it("translates the actions in Burmese", async () => {
    vi.stubGlobal("fetch", respond(200, page([created])));
    await renderPage("my");
    expect(rows()[0][2]).toBe(my.audit.actions.user.created);
    // Field names and role values too, not the raw keys.
    expect(rows()[0][4]).toBe(
      `${my.audit.fields.full_name}: — → Aye Aye; ${my.audit.fields.role}: — → ${my.roles.student}`,
    );
  });
});
