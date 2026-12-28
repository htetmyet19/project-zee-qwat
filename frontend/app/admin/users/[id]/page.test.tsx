// The user detail page, driven with a real QueryClient and a mocked fetch that
// behaves like the backend (Task 12 contract): GET/PATCH the user, the three
// account actions, login history, and the 404/403 answers.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import type { LoginEvent, Me, Paginated, SchoolUser } from "@/types/api";

import UserDetailPage from "./page";

let routeId = "7";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: routeId }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => `/admin/users/${routeId}`,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LINK = { url: "http://localhost:3000/activate?uid=Nw&token=new-link", expires_at: "2026-12-30T10:00:00Z" };

const ADMIN: Me = {
  id: 1,
  email: "admin@demo.test",
  full_name: "Daw Admin",
  role: "school_admin",
  preferred_language: "en",
  school: { id: 1, name: "Demo School", name_my: "" },
};

function makeUser(overrides: Partial<SchoolUser> = {}): SchoolUser {
  return {
    id: 7,
    email: "aye@demo.test",
    full_name: "Aye Aye",
    phone: "",
    role: "student",
    preferred_language: "my",
    status: "active",
    last_login: null,
    date_joined: "2026-12-26T10:00:00Z",
    ...overrides,
  };
}

function event(id: number, success: boolean): LoginEvent {
  return {
    id,
    success,
    ip_address: id % 2 ? "10.0.0.5" : null,
    user_agent: `Mozilla/5.0 Browser ${id}`,
    created_at: "2026-12-26T10:00:00Z",
  };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

type Answer = (body: unknown) => Promise<Response>;

interface Backend {
  /** The user as the server holds it; actions and PATCH update it. */
  user: SchoolUser | null;
  me?: Me;
  /** Status for GET /api/admin/users/7/ instead of 200 (e.g. 404, 403). */
  getStatus?: number;
  patch?: Answer;
  action?: Partial<Record<"activate" | "deactivate" | "reset-password", Answer>>;
  history?: (page: number) => Paginated<LoginEvent>;
}

function stubBackend(backend: Backend) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    if (url === "/api/auth/me/") return json(200, backend.me ?? ADMIN);
    const match = url.match(/^\/api\/admin\/users\/(\d+)\/(?:([a-z-]+)\/)?(?:\?page=(\d+))?$/);
    if (!match || !backend.user || Number(match[1]) !== backend.user.id) {
      return json(backend.getStatus ?? 404, { detail: "No SchoolUser matches the given query." });
    }
    const [, , sub, page] = match;
    if (!sub && method === "GET") {
      return backend.getStatus ? json(backend.getStatus, { detail: "Nope." }) : json(200, backend.user);
    }
    if (!sub && method === "PATCH") {
      if (backend.patch) return backend.patch(body);
      backend.user = { ...backend.user, ...body };
      return json(200, backend.user);
    }
    if (sub === "login-history" && method === "GET") {
      return json(200, backend.history?.(Number(page ?? 1)) ?? { count: 0, next: null, previous: null, results: [] });
    }
    if (method === "POST" && (sub === "activate" || sub === "deactivate" || sub === "reset-password")) {
      const custom = backend.action?.[sub];
      if (custom) return custom(body);
      if (sub === "deactivate") {
        backend.user = { ...backend.user, status: "inactive" };
        return json(200, backend.user);
      }
      if (sub === "activate") {
        backend.user = { ...backend.user, status: "active" };
        return json(200, { user: backend.user, activation_link: null });
      }
      backend.user = { ...backend.user, status: "pending" };
      return json(200, { activation_link: LINK });
    }
    return json(405, { detail: "Method not allowed." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function callsTo(fetchMock: ReturnType<typeof stubBackend>, method: string, url: string) {
  return fetchMock.mock.calls.filter(([u, init]) => u === url && (init?.method ?? "GET") === method);
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  routeId = "7";
  document.cookie = "csrftoken=test-token";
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

async function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
          <UserDetailPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function findButton(name: string, scope: ParentNode = document): HTMLButtonElement | undefined {
  return Array.from(scope.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
}

function button(name: string, scope: ParentNode = document): HTMLButtonElement {
  const found = findButton(name, scope);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

function dialog(): HTMLElement | null {
  return document.querySelector('[role="dialog"]');
}

function field(label: string): HTMLInputElement {
  const labelEl = Array.from(host.querySelectorAll("label")).find((l) => l.textContent?.startsWith(label));
  if (!labelEl) throw new Error(`No field "${label}"`);
  return document.getElementById(labelEl.htmlFor) as HTMLInputElement;
}

function type(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

/** Radix Tabs switch on a left-button mousedown. */
async function openTab(name: string) {
  const tab = Array.from(host.querySelectorAll('[role="tab"]')).find((t) => t.textContent === name) as HTMLElement;
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await flush();
}

function badge(): string {
  return host.querySelector("header h1")?.nextElementSibling?.textContent ?? "";
}

describe("User detail page", () => {
  it("loads the user and shows the header and the filled-in form", async () => {
    const fetchMock = stubBackend({ user: makeUser({ phone: "09-111" }) });
    await renderPage();

    expect(callsTo(fetchMock, "GET", "/api/admin/users/7/")).toHaveLength(1);
    expect(host.querySelector("h1")!.textContent).toBe("Aye Aye");
    expect(badge()).toBe("Active");
    expect(host.querySelector("header")!.textContent).toContain("Student");
    expect(host.querySelector("header")!.textContent).toContain("aye@demo.test");
    expect(host.querySelector('a[href="/admin/users"]')).not.toBeNull();
    expect(field("Full name").value).toBe("Aye Aye");
    expect(field("Email").value).toBe("aye@demo.test");
    expect(field("Phone").value).toBe("09-111");
    expect(button("Deactivate")).toBeTruthy();
    expect(button("Reset password")).toBeTruthy();
    expect(findButton("Activate")).toBeUndefined();
  });

  it("enables Save only after a change and PATCHes just the changed fields", async () => {
    const fetchMock = stubBackend({ user: makeUser() });
    await renderPage();

    const save = button("Save changes");
    expect(save.disabled).toBe(true);
    type(field("Phone"), "09-123");
    expect(save.disabled).toBe(false);
    type(field("Phone"), "");
    expect(save.disabled).toBe(true);
    type(field("Phone"), " 09-123 ");
    await click(save);

    const patches = callsTo(fetchMock, "PATCH", "/api/admin/users/7/");
    expect(patches).toHaveLength(1);
    expect(JSON.parse(patches[0][1]!.body as string)).toEqual({ phone: "09-123" });
    expect(new Headers(patches[0][1]!.headers).get("X-CSRFToken")).toBe("test-token");
    expect(host.textContent).toContain("Changes saved.");
    expect(field("Phone").value).toBe("09-123");
    expect(button("Save changes").disabled).toBe(true);
  });

  it("shows a business-rule error from the API as a translated inline alert", async () => {
    stubBackend({
      user: makeUser(),
      patch: () => json(400, { detail: "You no longer have permission to do this." }),
    });
    await renderPage();

    type(field("Full name"), "Aye Aye Mon");
    await click(button("Save changes"));

    expect(host.querySelector('[role="alert"]')!.textContent).toBe("You no longer have permission to do this.");
    expect(host.textContent).not.toContain("Changes saved.");
    expect(button("Save changes").disabled).toBe(false);
  });

  it("puts the duplicate-email rule on the Email field", async () => {
    stubBackend({ user: makeUser(), patch: () => json(400, { detail: "A user with this email already exists." }) });
    await renderPage();

    type(field("Email"), "taken@demo.test");
    await click(button("Save changes"));

    const email = field("Email");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    const describedBy = email.getAttribute("aria-describedby")!.split(" ");
    expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toContain(
      "A user with this email already exists.",
    );
  });

  it("warns that a pending user's old link stopped working after their email changes", async () => {
    stubBackend({ user: makeUser({ status: "pending" }) });
    await renderPage();
    const notice = () =>
      Array.from(host.querySelectorAll('[role="status"]')).find((el) =>
        el.textContent?.includes("activation link no longer works"),
      );

    // Other fields don't touch the link.
    type(field("Phone"), "09-123");
    await click(button("Save changes"));
    expect(host.textContent).toContain("Changes saved.");
    expect(notice()).toBeUndefined();

    type(field("Email"), "aye.new@demo.test");
    await click(button("Save changes"));

    expect(notice()!.textContent).toBe(en.admin.users.detail.form.linkCancelled);
    expect(notice()!.textContent).toContain("Use Reset password to get a new link");
  });

  it("doesn't show the old-link warning for an active user's email change", async () => {
    stubBackend({ user: makeUser({ status: "active" }) });
    await renderPage();

    type(field("Email"), "aye.new@demo.test");
    await click(button("Save changes"));

    expect(host.textContent).toContain("Changes saved.");
    expect(host.textContent).not.toContain("The earlier activation link no longer works");
  });

  it("deactivates and reactivates through confirm modals, updating the badge in place", async () => {
    const fetchMock = stubBackend({ user: makeUser() });
    await renderPage();

    await click(button("Deactivate"));
    expect(dialog()!.textContent).toContain("Deactivate Aye Aye?");
    expect(callsTo(fetchMock, "POST", "/api/admin/users/7/deactivate/")).toHaveLength(0);
    await click(button("Deactivate", dialog()!));

    expect(callsTo(fetchMock, "POST", "/api/admin/users/7/deactivate/")).toHaveLength(1);
    expect(dialog()).toBeNull();
    expect(badge()).toBe("Inactive");
    expect(findButton("Deactivate")).toBeUndefined();
    // Focus moves to the button that replaced Deactivate, not to the page body.
    expect(document.activeElement).toBe(button("Activate"));
    // An inactive user can't have their password reset (the backend refuses).
    expect(findButton("Reset password")).toBeUndefined();

    await click(button("Activate"));
    expect(dialog()!.textContent).toContain("Activate Aye Aye?");
    await click(button("Activate", dialog()!));

    expect(callsTo(fetchMock, "POST", "/api/admin/users/7/activate/")).toHaveLength(1);
    expect(dialog()).toBeNull();
    expect(badge()).toBe("Active");
    expect(document.activeElement).toBe(button("Deactivate"));
  });

  it("shows the new activation link once when reactivating a user who never set a password", async () => {
    const backend: Backend = { user: makeUser({ status: "inactive" }) };
    backend.action = {
      activate: () => {
        backend.user = { ...backend.user!, status: "pending" };
        return json(200, { user: backend.user, activation_link: LINK });
      },
    };
    stubBackend(backend);
    await renderPage();

    await click(button("Activate"));
    await click(button("Activate", dialog()!));

    const modal = dialog()!;
    expect((modal.querySelector("input[readonly]") as HTMLInputElement).value).toBe(LINK.url);
    expect(modal.textContent).toContain("This link is shown only once.");
    expect(badge()).toBe("Pending");
    await click(button("Done", modal));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button("Deactivate"));
  });

  it("resets the password after confirming and shows the new link exactly once", async () => {
    const fetchMock = stubBackend({ user: makeUser() });
    await renderPage();

    await click(button("Reset password"));
    expect(dialog()!.textContent).toContain("Reset Aye Aye's password?");
    await click(button("Reset password", dialog()!));

    expect(callsTo(fetchMock, "POST", "/api/admin/users/7/reset-password/")).toHaveLength(1);
    const modal = dialog()!;
    expect((modal.querySelector("input[readonly]") as HTMLInputElement).value).toBe(LINK.url);
    expect(modal.textContent).toContain("This link is shown only once. Share it with the user.");
    expect(badge()).toBe("Pending");

    await click(button("Done", modal));
    expect(dialog()).toBeNull();
    // Opening the action again starts from the confirmation, not the old link.
    await click(button("Reset password"));
    expect(dialog()!.querySelector("input[readonly]")).toBeNull();
  });

  it("shows an action's rule error inside its confirm modal", async () => {
    stubBackend({
      user: makeUser(),
      action: { deactivate: () => json(400, { detail: "This user is already inactive." }) },
    });
    await renderPage();

    await click(button("Deactivate"));
    await click(button("Deactivate", dialog()!));

    expect(dialog()!.querySelector('[role="alert"]')!.textContent).toBe("This user is already inactive.");
  });

  it("protects the admin's own account: no Deactivate, no Reset password and a locked Role field", async () => {
    stubBackend({ user: makeUser({ id: 1, role: "school_admin", email: "admin@demo.test" }) });
    routeId = "1";
    await renderPage();

    expect(host.querySelector("h1")!.textContent).toBe("Aye Aye");
    expect(findButton("Deactivate")).toBeUndefined();
    // Resetting their own password would sign them out and lose the one-time link.
    expect(findButton("Reset password")).toBeUndefined();
    const roleTrigger = host.querySelector('[data-slot="select-trigger"]') as HTMLButtonElement;
    expect(roleTrigger.disabled).toBe(true);
    expect(host.textContent).toContain("You can't change your own role.");
  });

  it("refreshes the signed-in user (header, profile menu) after admins edit their own details", async () => {
    const backend: Backend = { user: makeUser({ id: 1, role: "school_admin", email: "admin@demo.test" }) };
    const fetchMock = stubBackend(backend);
    routeId = "1";
    await renderPage();
    const meCalls = () => callsTo(fetchMock, "GET", "/api/auth/me/").length;
    const before = meCalls();

    type(field("Full name"), "Daw Admin Renamed");
    await click(button("Save changes"));

    expect(host.textContent).toContain("Changes saved.");
    expect(meCalls()).toBeGreaterThan(before);
  });

  it("lists login history newest first and pages through it", async () => {
    const fetchMock = stubBackend({
      user: makeUser(),
      history: (page) => ({
        count: 25,
        next: page === 1 ? "next" : null,
        previous: page === 1 ? null : "prev",
        results: page === 1 ? [event(25, true), event(24, false)] : [event(5, true)],
      }),
    });
    await renderPage();
    expect(callsTo(fetchMock, "GET", "/api/admin/users/7/login-history/")).toHaveLength(0);

    await openTab("Login history");

    expect(callsTo(fetchMock, "GET", "/api/admin/users/7/login-history/")).toHaveLength(1);
    const headers = Array.from(host.querySelectorAll("thead th"), (th) => th.textContent);
    expect(headers).toEqual(["Time", "Result", "IP address", "Browser"]);
    const rows = Array.from(host.querySelectorAll("tbody tr"), (tr) =>
      Array.from(tr.querySelectorAll("td"), (td) => td.textContent),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].slice(1)).toEqual(["Success", "10.0.0.5", "Mozilla/5.0 Browser 25"]);
    expect(rows[1].slice(1)).toEqual(["Failed", "—", "Mozilla/5.0 Browser 24"]);
    expect(rows[0][0]).toContain("2026");
    expect(host.textContent).toContain("1–20 of 25");

    await click(button("Next"));
    expect(callsTo(fetchMock, "GET", "/api/admin/users/7/login-history/?page=2")).toHaveLength(1);
    expect(host.textContent).toContain("21–25 of 25");
    expect(host.querySelectorAll("tbody tr")).toHaveLength(1);
  });

  it("shows 'User not found' for another school's or an unknown user (404)", async () => {
    stubBackend({ user: null });
    await renderPage();

    expect(host.textContent).toContain("User not found");
    expect(host.querySelector('a[href="/admin/users"]')).not.toBeNull();
    expect(host.querySelector("form")).toBeNull();
  });

  it("shows 'User not found' without asking the API for an id that isn't a number", async () => {
    const fetchMock = stubBackend({ user: makeUser() });
    routeId = "abc";
    await renderPage();

    expect(host.textContent).toContain("User not found");
    expect(fetchMock.mock.calls.filter(([u]) => u.startsWith("/api/admin/"))).toHaveLength(0);
  });

  it("shows a no-access state for a signed-in user who isn't a school admin (403)", async () => {
    stubBackend({ user: makeUser(), getStatus: 403 });
    await renderPage();

    expect(host.querySelector('[role="alert"]')!.textContent).toContain("You don't have access to user management");
    expect(host.querySelector("form")).toBeNull();
    expect(findButton("Deactivate")).toBeUndefined();
  });
});
