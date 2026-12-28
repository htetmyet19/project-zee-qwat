// The School settings page, driven with a real QueryClient and a mocked fetch:
// what each card shows, what each card sends (and only that), how the save
// updates the cache and the signed-in user, and how errors show up.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { SCHOOL_SETTINGS_KEY } from "@/services/school-settings";
import type { SchoolSettings } from "@/types/school-settings";

import SchoolSettingsPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SETTINGS: SchoolSettings = {
  code: "e2e",
  name: "E2E Test School",
  name_my: "",
  address_en: "",
  address_my: "",
  phone: "",
  email: "",
  attendance_mode: "day",
  school_week: "mon_fri",
  period_attendance_ready: false,
  updated_at: null,
};

const SETTINGS_URL = "/api/admin/school-settings/";

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
}

type Answer = (method: string, body: unknown) => Promise<Response> | undefined;

/**
 * GET answers `settings`; PATCH echoes the body onto it with a new
 * `updated_at`, unless `answer` returns a response first.
 */
function stubApi(settings: SchoolSettings = SETTINGS, answer?: Answer) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const path = url.split("?")[0];
    if (path === "/api/auth/csrf/") return json(200, {});
    if (path !== SETTINGS_URL) return json(404, { detail: "Not found." });
    const answered = answer?.(method, body);
    if (answered) return answered;
    if (method === "PATCH") return json(200, { ...settings, ...body, updated_at: "2026-12-28T04:00:00Z" });
    return json(200, settings);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function calls(fetchMock: ReturnType<typeof stubApi>, method: string) {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET") === method)
    .map(([url, init]) => ({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined }));
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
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
          <SchoolSettingsPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return queryClient;
}

function button(name: string, scope: ParentNode = host): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll("button")).find((b) => b.textContent?.trim().startsWith(name));
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

/** The card (section) whose heading is `title`. */
function card(title: string): HTMLElement {
  const heading = Array.from(host.querySelectorAll("h2")).find((h) => h.textContent === title);
  const section = heading?.closest("section");
  if (!section) throw new Error(`No card "${title}"`);
  return section;
}

/** The text input labelled `label` (the label may end in "(optional)"). */
function field(label: string): HTMLInputElement {
  const labelEl = Array.from(host.querySelectorAll("label")).find((l) => l.textContent?.startsWith(label));
  const input = labelEl ? document.getElementById(labelEl.htmlFor) : null;
  if (!(input instanceof HTMLInputElement)) throw new Error(`No field "${label}"`);
  return input;
}

/** The radio whose label reads `label`. */
function radio(label: string): HTMLInputElement {
  const labelEl = Array.from(host.querySelectorAll("label")).find((l) => l.textContent?.trim() === label);
  const input = labelEl?.querySelector<HTMLInputElement>('input[type="radio"]');
  if (!input) throw new Error(`No radio "${label}"`);
  return input;
}

/** The error text linked to a field through aria-describedby (not its hint). */
function errorFor(input: HTMLElement): string | null {
  const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
  const errorId = ids.find((id) => id.endsWith("-error"));
  return errorId ? (document.getElementById(errorId)?.textContent ?? null) : null;
}

function statusText(scope: HTMLElement): string {
  return scope.querySelector('[role="status"]')?.textContent ?? "";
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

describe("School settings page", () => {
  it("shows the profile and the rules from the API", async () => {
    stubApi();
    await renderPage();

    expect(host.querySelector("h1")?.textContent).toBe("Settings");
    expect(field("School name (English)").value).toBe("E2E Test School");
    expect(field("School code").value).toBe("e2e");
    expect(field("School code").readOnly).toBe(true);
    expect(radio("Once a day").checked).toBe(true);
    expect(radio("Monday to Friday").checked).toBe(true);
    expect(radio("Monday to Saturday").checked).toBe(false);
    expect(host.textContent).toContain("Shown on printed documents such as receipts and report cards.");
  });

  it("disables Per period while the timetable isn't ready", async () => {
    stubApi();
    await renderPage();

    const period = radio("Per period");
    expect(period.disabled).toBe(true);
    const describedBy = period.getAttribute("aria-describedby");
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe("Needs the timetable (coming soon)");

    act(() => root.unmount());
    root = createRoot(host);
    stubApi({ ...SETTINGS, period_attendance_ready: true });
    await renderPage();

    expect(radio("Per period").disabled).toBe(false);
    expect(host.textContent).not.toContain("Needs the timetable (coming soon)");
  });

  it("saves the profile card alone and refreshes the signed-in user", async () => {
    const fetchMock = stubApi();
    const queryClient = await renderPage();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    type(field("School name (Burmese)"), " ဇီးကွက် ");
    type(field("Phone"), "09 111 222 333");
    await click(button("Save profile"));

    expect(calls(fetchMock, "PATCH")).toEqual([
      {
        url: SETTINGS_URL,
        body: {
          name: "E2E Test School",
          name_my: "ဇီးကွက်",
          address_en: "",
          address_my: "",
          phone: "09 111 222 333",
          email: "",
        },
      },
    ]);
    expect(statusText(card("School profile"))).toBe("School profile saved.");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["me"] });
    // The response replaces the cached settings; the GET isn't sent again.
    expect(queryClient.getQueryData(SCHOOL_SETTINGS_KEY)).toEqual({
      ...SETTINGS,
      name_my: "ဇီးကွက်",
      phone: "09 111 222 333",
      updated_at: "2026-12-28T04:00:00Z",
    });
    expect(calls(fetchMock, "GET").filter((call) => call.url === SETTINGS_URL)).toHaveLength(1);
    // The form now holds the saved (trimmed) values.
    expect(field("School name (Burmese)").value).toBe("ဇီးကွက်");
  });

  it("fetches a CSRF token first when there's no CSRF cookie", async () => {
    document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Save rules"));

    const urls = fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${url}`);
    expect(urls.indexOf("GET /api/auth/csrf/")).toBeGreaterThan(-1);
    expect(urls.indexOf("GET /api/auth/csrf/")).toBeLessThan(urls.indexOf(`PATCH ${SETTINGS_URL}`));
  });

  it("checks the name before sending", async () => {
    const fetchMock = stubApi();
    await renderPage();

    type(field("School name (English)"), "");
    await click(button("Save profile"));

    expect(errorFor(field("School name (English)"))).toBe("Enter the school's name in English.");
    expect(field("School name (English)").getAttribute("aria-invalid")).toBe("true");
    expect(calls(fetchMock, "PATCH")).toEqual([]);
  });

  it("saves the rules card alone", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = stubApi(SETTINGS, (method, body) =>
      method === "PATCH"
        ? held.then(
            () => new Response(JSON.stringify({ ...SETTINGS, ...(body as object), updated_at: "2026-12-28T04:00:00Z" })),
          )
        : undefined,
    );
    await renderPage();
    const rules = card("School rules");

    await click(radio("Monday to Saturday"));
    await click(button("Save rules", rules));

    // While the save is in flight, Save can't be pressed again.
    expect(button("Saving…", rules).disabled).toBe(true);
    await act(async () => release());
    await flush();

    expect(calls(fetchMock, "PATCH")).toEqual([{ url: SETTINGS_URL, body: { attendance_mode: "day", school_week: "mon_sat" } }]);
    expect(button("Save rules", rules).disabled).toBe(false);
    expect(statusText(rules)).toBe("School rules saved.");
    expect(statusText(card("School profile"))).toBe("");

    // The next edit clears the saved line.
    await click(radio("Monday to Friday"));
    expect(statusText(rules)).toBe("");
  });

  it("keeps a stored Per period choice when saving the rules", async () => {
    const fetchMock = stubApi({ ...SETTINGS, attendance_mode: "period" });
    await renderPage();

    expect(radio("Per period").checked).toBe(true);
    expect(radio("Per period").disabled).toBe(true);
    await click(radio("Monday to Saturday"));
    await click(button("Save rules"));

    expect(calls(fetchMock, "PATCH")).toEqual([
      { url: SETTINGS_URL, body: { attendance_mode: "period", school_week: "mon_sat" } },
    ]);
  });

  it("shows server field errors on the right field, in the UI language", async () => {
    stubApi(SETTINGS, (method) =>
      method === "PATCH" ? json(400, { phone: ["Ensure this field has no more than 40 characters."] }) : undefined,
    );
    await renderPage();

    type(field("Phone"), "09 111 222 333");
    await click(button("Save profile"));

    expect(errorFor(field("Phone"))).toBe("Ensure this field has no more than 40 characters.");
    expect(field("Phone").getAttribute("aria-invalid")).toBe("true");
    expect(statusText(card("School profile"))).toBe("");

    act(() => root.unmount());
    root = createRoot(host);
    stubApi(SETTINGS, (method) =>
      method === "PATCH"
        ? json(400, { attendance_mode: ["Per-period attendance needs the timetable, which isn't built yet."] })
        : undefined,
    );
    await renderPage("my");

    await click(button(my.admin.schoolSettings.rules.save));

    expect(host.textContent).toContain(my.admin.schoolSettings.errors.periodLocked);
    expect(host.textContent).not.toContain("Per-period attendance needs the timetable, which isn't built yet.");
  });

  it("shows a generic message when saving fails without field errors", async () => {
    stubApi(SETTINGS, (method) => (method === "PATCH" ? json(500, "<h1>Server Error</h1>") : undefined));
    await renderPage();

    type(field("Address (English)"), "1 School Road");
    await click(button("Save profile"));

    const profile = card("School profile");
    expect(profile.querySelector('[role="alert"]')?.textContent).toBe("We couldn't save. Try again.");
    expect(field("Address (English)").value).toBe("1 School Road");
    expect(statusText(profile)).toBe("");
  });

  it("shows a no-access state for a 403", async () => {
    stubApi(SETTINGS, () => json(403, { detail: "You do not have permission to perform this action." }));
    await renderPage();

    expect(host.textContent).toContain("You don't have access to school settings");
    expect(host.querySelector("form")).toBeNull();
    expect(host.querySelector("button")).toBeNull();
  });

  it("offers a retry when the settings can't be loaded", async () => {
    const fetchMock = stubApi(SETTINGS, () => json(500, "<h1>Server Error</h1>"));
    await renderPage();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain("We couldn't load the school settings");
    expect(host.querySelector("form")).toBeNull();
    expect(calls(fetchMock, "GET")).toHaveLength(1);

    await click(button("Try again"));

    expect(calls(fetchMock, "GET")).toHaveLength(2);
  });
});
