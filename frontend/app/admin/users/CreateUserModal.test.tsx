// The create-user flow, driven through the Users page with a real QueryClient
// and a mocked fetch: open the modal, fill the form, and check what each API
// answer does.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import type { CreatedSchoolUser, Paginated, SchoolUser } from "@/types/api";

import UsersPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/users",
  useSearchParams: () => new URLSearchParams(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LINK_URL = "http://localhost:3000/activate?uid=MTI&token=abc-123";

const created: CreatedSchoolUser = {
  id: 12,
  email: "new@demo.test",
  full_name: "New Teacher",
  phone: "",
  role: "faculty",
  preferred_language: "en",
  status: "pending",
  last_login: null,
  date_joined: "2026-12-26T10:00:00Z",
  activation_link: { url: LINK_URL, expires_at: "2026-12-29T10:00:00Z" },
};

const emptyList: Paginated<SchoolUser> = { count: 0, next: null, previous: null, results: [] };

type PostAnswer = () => Promise<Response>;

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/** GET /api/admin/users/ lists nobody; POST answers with `post`. */
function stubApi(post: PostAnswer) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url === "/api/admin/users/") {
      return post();
    }
    if (url.startsWith("/api/admin/users/")) {
      return json(200, emptyList);
    }
    return json(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function listCalls(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls.filter(([url, init]) => url.startsWith("/api/admin/users/") && init?.method === "GET");
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  // A signed-in browser already has Django's CSRF cookie.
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
  for (let i = 0; i < 5; i++) {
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
          <UsersPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function button(name: string, scope: ParentNode = document): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

function dialog(): HTMLElement | null {
  return document.querySelector('[role="dialog"]');
}

/** The input labelled `label` inside the dialog. */
function field(label: string): HTMLInputElement {
  const labelEl = Array.from(dialog()!.querySelectorAll("label")).find((l) => l.textContent?.startsWith(label));
  if (!labelEl) throw new Error(`No field "${label}"`);
  return document.getElementById(labelEl.htmlFor) as HTMLInputElement;
}

/** The error text linked to a field through aria-describedby. */
function errorFor(input: HTMLElement): string | null {
  const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent).find(Boolean) ?? null;
}

function type(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Radix Select keeps a hidden native <select> in sync for forms; choosing on it calls onValueChange. */
function choose(name: string, value: string) {
  const select = dialog()!.querySelector(`select[name="${name}"]`) as HTMLSelectElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function openAndFill() {
  act(() => button("Create user", host).click());
  await flush();
  expect(dialog()).not.toBeNull();
  type(field("Full name"), "New Teacher");
  type(field("Email"), "new@demo.test");
  choose("role", "faculty");
}

async function submit() {
  await act(async () => {
    button("Create user", dialog()!).click();
  });
  await flush();
}

describe("Create user modal", () => {
  it("shows the one-time link with Copy and the warning after a 201, and refreshes the list", async () => {
    const fetchMock = stubApi(() => json(201, created));
    await renderPage();
    const listCallsBefore = listCalls(fetchMock).length;

    await openAndFill();
    await submit();

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({
      email: "new@demo.test",
      full_name: "New Teacher",
      phone: "",
      role: "faculty",
      preferred_language: "en",
    });
    expect(new Headers(post[1]!.headers).get("X-CSRFToken")).toBe("test-token");

    const modal = dialog()!;
    expect(modal.textContent).toContain("User created");
    expect(modal.textContent).toContain("New Teacher (new@demo.test)");
    expect((modal.querySelector("input[readonly]") as HTMLInputElement).value).toBe(LINK_URL);
    expect(modal.textContent).toContain("This link is shown only once. Share it with the user.");
    expect(listCalls(fetchMock).length).toBeGreaterThan(listCallsBefore);

    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await act(async () => {
      button("Copy", modal).click();
    });
    expect(writeText).toHaveBeenCalledWith(LINK_URL);
    expect(button("Copied", modal)).toBeTruthy();
  });

  it("puts the duplicate-email rule on the Email field", async () => {
    stubApi(() => json(400, { detail: "A user with this email already exists." }));
    await renderPage();
    await openAndFill();
    await submit();

    const email = field("Email");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(errorFor(email)).toBe("A user with this email already exists.");
    expect(dialog()!.querySelector('[role="alert"]')).toBeNull();
    expect(dialog()!.textContent).not.toContain("User created");
  });

  it("puts DRF field errors on their fields", async () => {
    stubApi(() => json(400, { email: ["Enter a valid email address."], role: ['"x" is not a valid choice.'] }));
    await renderPage();
    await openAndFill();
    await submit();

    expect(errorFor(field("Email"))).toBe("Enter a valid email address.");
    const roleTrigger = dialog()!.querySelector('[data-slot="select-trigger"]')!;
    expect(roleTrigger.getAttribute("aria-invalid")).toBe("true");
    expect(errorFor(roleTrigger as HTMLElement)).toBe('"x" is not a valid choice.');
  });

  it("shows the generic message for a 500 with a non-JSON body", async () => {
    stubApi(() => Promise.resolve(new Response("<html>Server Error</html>", { status: 500 })));
    await renderPage();
    await openAndFill();
    await submit();

    expect(dialog()!.querySelector('[role="alert"]')!.textContent).toBe(
      "We couldn't create the user. Please try again.",
    );
  });

  it("can't be closed while the request is in flight, so the link isn't lost", async () => {
    let answer: (response: Response) => void = () => {};
    stubApi(() => new Promise<Response>((resolve) => (answer = resolve)));
    await renderPage();
    await openAndFill();
    await submit();

    const modal = dialog()!;
    expect(button("Creating…", modal).disabled).toBe(true);
    expect(button("Cancel", modal).disabled).toBe(true);
    expect(modal.querySelector('button[aria-label="Close"]')).toBeNull();

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    const overlay = document.querySelector('[data-slot="dialog-overlay"]')!;
    act(() => {
      overlay.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    await flush();
    expect(dialog()).not.toBeNull();

    // Once the answer arrives, the link is shown in the same modal.
    await act(async () => {
      answer(new Response(JSON.stringify(created), { status: 201 }));
    });
    await flush();
    expect(dialog()!.textContent).toContain("User created");
  });

  it("closes on Escape when nothing is in flight (control for the test above)", async () => {
    stubApi(() => json(201, created));
    await renderPage();
    await openAndFill();

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await flush();
    expect(dialog()).toBeNull();
  });
});
