import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import type { Paginated, SchoolUser } from "@/types/api";

import UsersPage from "./page";

const push = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/admin/users",
  useSearchParams: () => new URLSearchParams(search),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const aye: SchoolUser = {
  id: 7,
  email: "aye@demo.test",
  full_name: "Aye Aye",
  phone: "",
  role: "student",
  preferred_language: "my",
  status: "pending",
  last_login: null,
  date_joined: "2026-12-26T10:00:00Z",
};

function page(results: SchoolUser[], count = results.length): Paginated<SchoolUser> {
  return { count, next: null, previous: null, results };
}

function respond(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  search = "";
  push.mockReset();
  // The browser is on this page (useUrlFilters writes only while it is).
  window.history.replaceState(null, "", "/admin/users");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
          <UsersPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  // Let the query resolve and React commit the result.
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

describe("Users page", () => {
  it("lists the school's users with translated role and status", async () => {
    const fetchMock = respond(200, page([aye]));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/users/", expect.anything());
    const cells = Array.from(host.querySelectorAll("tbody td"), (td) => td.textContent);
    expect(cells).toEqual(["Aye Aye", "aye@demo.test", "Student", "Pending", "—"]);
    expect(host.querySelector('a[href="/admin/users/7"]')).not.toBeNull();
    expect(host.querySelector('a[href="/admin/audit-log"]')).not.toBeNull();
    expect(host.textContent).toContain("1–1 of 1");

    act(() => (host.querySelector("tbody tr") as HTMLElement).click());
    expect(push).toHaveBeenCalledWith("/admin/users/7");
    // The name link is the row's one tab stop; the row itself isn't a second one.
    expect(host.querySelector("tbody tr")!.hasAttribute("tabindex")).toBe(false);
  });

  it("sends the filters and page from the URL", async () => {
    search = "search=aye&role=student&status=pending&page=2&role_bogus=1";
    const fetchMock = respond(200, page([aye], 21));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/users/?search=aye&role=student&status=pending&page=2",
      expect.anything(),
    );
    expect(host.textContent).toContain("21–21 of 21");
  });

  it("ignores filter values the API doesn't accept", async () => {
    search = "role=super_admin&status=deleted&page=-3";
    const fetchMock = respond(200, page([]));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/users/", expect.anything());
    expect(host.textContent).toContain("No users found");
  });

  it("offers to clear the filters when a filtered search finds nobody", async () => {
    search = "search=nobody";
    vi.stubGlobal("fetch", respond(200, page([])));
    await renderPage();

    expect(host.textContent).toContain("No users found");
    expect(host.querySelector("input")!.value).toBe("nobody");

    // The mocked useSearchParams doesn't follow replaceState, like Next's
    // transition-delayed update: the search box must still come back empty.
    const replaceState = vi.spyOn(window.history, "replaceState");
    const clear = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Clear filters")!;
    act(() => clear.click());
    expect(replaceState).toHaveBeenCalledWith(null, "", "/admin/users");
    expect(host.querySelector("input")!.value).toBe("");
  });

  describe("a search still waiting for the typing pause", () => {
    function typeSearch(text: string) {
      const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      act(() => input.focus());
      act(() => {
        setValue.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      return input;
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it("doesn't overwrite a link navigation that happens before the pause ends", async () => {
      vi.stubGlobal("fetch", respond(200, page([aye])));
      await renderPage();
      vi.useFakeTimers();

      typeSearch("ay");
      // A link (row, sidebar, Audit log) navigates: Next pushes the new URL.
      window.history.pushState(null, "", "/admin/users/7");
      act(() => vi.advanceTimersByTime(300));

      expect(window.location.pathname + window.location.search).toBe("/admin/users/7");
    });

    it("puts the search in the URL at once when the user clicks away, before the link's click runs", async () => {
      vi.stubGlobal("fetch", respond(200, page([aye])));
      await renderPage();
      vi.useFakeTimers();

      const input = typeSearch("ay");
      act(() => vi.advanceTimersByTime(100));
      // mousedown on the link blurs the search box first.
      act(() => input.blur());
      expect(window.location.pathname + window.location.search).toBe("/admin/users?search=ay");

      window.history.pushState(null, "", "/admin/users/7");
      act(() => vi.advanceTimersByTime(1000));
      expect(window.location.pathname + window.location.search).toBe("/admin/users/7");
    });
  });

  it("shows a no-access state for a signed-in user who isn't a school admin (403)", async () => {
    vi.stubGlobal("fetch", respond(403, { detail: "You do not have permission to perform this action." }));
    await renderPage();

    expect(host.querySelector('[role="alert"]')!.textContent).toContain("You don't have access to user management");
    expect(host.textContent).not.toContain("Create user");
    expect(host.querySelector("table")).toBeNull();
  });

  it("offers a retry when the list can't be loaded", async () => {
    vi.stubGlobal("fetch", respond(500, "Server Error"));
    await renderPage();

    expect(host.querySelector('[role="alert"]')!.textContent).toContain("We couldn't load the users");
    expect(host.textContent).toContain("Try again");
  });
});
