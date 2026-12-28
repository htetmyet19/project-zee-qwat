// The Staff tab: the list with its columns and badges, the filters in the URL
// and in the request (active staff by default), the empty states, paging, and
// the announcement after a save. The form itself is tested in
// StaffFormModal.test.tsx.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { StaffMember } from "@/types/staff";

import { StaffTab } from "./StaffTab";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/faculty"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const driver: StaffMember = {
  id: 1,
  staff_code: "S-001",
  full_name: "U Aung Naing",
  name_my: "ဦးအောင်နိုင်",
  position: "Driver",
  position_my: "ယာဉ်မောင်း",
  staff_type: "non_teaching",
  joined_on: "2024-06-03",
  left_on: null,
  phone: "09 400 000 011",
  email: "",
  address: "",
  is_active: true,
  status: "active",
  user: null,
  created_at: "2026-01-05T09:00:00+06:30",
};

const teacher: StaffMember = {
  ...driver,
  id: 2,
  staff_code: "T-001",
  full_name: "Daw Hnin Wai",
  name_my: "",
  position: "Myanmar teacher",
  position_my: "",
  staff_type: "teaching",
  phone: "09 400 000 001",
  user: { id: 7, email: "teacher1@demo.zeeqwat.test", full_name: "Daw Hnin Wai", role: "faculty", is_active: true },
};

function respond(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/** Answers the list with `rows` (and `count`), the form's requests with the driver. */
function stubApi({ rows = [driver, teacher], count }: { rows?: StaffMember[]; count?: number } = {}) {
  const requests: string[] = [];
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.split("?")[0];
    if (method === "GET" && path === "/api/admin/staff/") {
      requests.push(url);
      return respond(200, { count: count ?? rows.length, next: null, previous: null, results: rows });
    }
    if (method === "GET" && path === "/api/admin/staff/account-options/") return respond(200, []);
    if (method === "POST" && path === "/api/admin/staff/") return respond(201, driver);
    return respond(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { requests, last: () => requests[requests.length - 1] };
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T10:00:00+06:30"));
  document.cookie = "csrftoken=test-token";
  setTestUrl("/admin/faculty");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function flush() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

/** Waits (inside act) until `check` passes, e.g. for the search box's 300 ms pause. */
async function waitUntil(check: () => void) {
  for (let i = 0; ; i++) {
    try {
      check();
      return;
    } catch (error) {
      if (i >= 100) throw error;
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

async function renderTab(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "my" ? my : en} timeZone="Asia/Yangon">
          <StaffTab />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function bodyRows(): HTMLTableRowElement[] {
  return Array.from(host.querySelectorAll<HTMLTableRowElement>("tbody tr"));
}

function button(name: string, scope: ParentNode = document.body): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

/** The control labelled `label` (labels may add "(optional)"). */
function field<T extends HTMLElement = HTMLInputElement>(label: string, scope: ParentNode = document.body): T {
  const found = Array.from(scope.querySelectorAll("label")).find((l) => {
    const text = l.textContent?.trim() ?? "";
    return text === label || text.startsWith(`${label}(`);
  });
  const id = found?.getAttribute("for");
  const control = id ? document.getElementById(id) : null;
  if (!control) throw new Error(`No field "${label}"`);
  return control as T;
}

async function choose(select: HTMLSelectElement, text: string) {
  const found = Array.from(select.options).find((o) => o.textContent?.trim() === text);
  if (!found) throw new Error(`No option "${text}"`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, found.value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

function searchBox(): HTMLInputElement {
  return host.querySelector<HTMLInputElement>('input[type="search"]')!;
}

describe("StaffTab", () => {
  it("lists staff with code, name, position, type, phone, login and status", async () => {
    stubApi();
    await renderTab();

    const [first, second] = bodyRows();
    for (const text of ["S-001", "U Aung Naing", "Driver", "Non-teaching staff", "09 400 000 011", "No login", "Active"]) {
      expect(first.textContent).toContain(text);
    }
    expect(second.textContent).toContain("teacher1@demo.zeeqwat.test · Faculty");
    expect(host.querySelector("caption")?.textContent).toBe("Staff members, by name");
  });

  it("shows the warning badges", async () => {
    stubApi({
      rows: [
        {
          ...teacher,
          status: "left",
          left_on: "2026-11-30",
          user: { ...teacher.user!, role: "parent", is_active: false },
        },
      ],
    });
    await renderTab();

    const [row] = bodyRows();
    expect(row.textContent).toContain("Left");
    expect(row.textContent).toContain("Login inactive");
    expect(row.textContent).toContain("Login role changed");
  });

  it("shows Burmese names and positions in Burmese", async () => {
    stubApi({ rows: [driver] });
    await renderTab("my");

    const [row] = bodyRows();
    expect(row.textContent).toContain("ဦးအောင်နိုင်");
    expect(row.textContent).toContain("ယာဉ်မောင်း");
  });

  it("asks for active staff by default and writes filters to the URL", async () => {
    const api = stubApi({ count: 21 });
    await renderTab();
    expect(api.requests[0]).toBe("/api/admin/staff/?status=active");

    await choose(field<HTMLSelectElement>("Status"), "All statuses");
    expect(api.last()).toBe("/api/admin/staff/");
    expect(window.location.search).toContain("status=all");

    await choose(field<HTMLSelectElement>("Type"), "Non-teaching staff");
    await choose(field<HTMLSelectElement>("Login"), "No login");
    expect(api.last()).toContain("staff_type=non_teaching&login=none");

    await click(button("Next"));
    expect(api.last()).toContain("page=2");

    await type(searchBox(), "Aung");
    await waitUntil(() => expect(api.last()).toContain("search=Aung"));
    expect(api.last()).not.toContain("page=");
    expect(window.location.search).not.toContain("page=");
  });

  it("guides the first step when there's no staff", async () => {
    stubApi({ rows: [] });
    await renderTab();
    expect(host.textContent).toContain("Add your first staff member");

    act(() => root.unmount());
    root = createRoot(host);
    setTestUrl("/admin/faculty", "?status=left");
    const api = stubApi({ rows: [] });
    await renderTab();
    expect(api.requests[0]).toBe("/api/admin/staff/?status=left");
    expect(host.textContent).toContain("No staff member matches these filters.");

    await click(button("Show all staff", host));
    expect(window.location.search).toBe("");
    expect(api.last()).toBe("/api/admin/staff/?status=active");
  });

  it("pages through the list", async () => {
    const api = stubApi({ count: 21 });
    await renderTab();

    await click(button("Next"));
    expect(api.last()).toBe("/api/admin/staff/?status=active&page=2");
  });

  it("announces a saved record and returns focus", async () => {
    stubApi({ rows: [], count: 0 });
    await renderTab();

    const add = button("Add staff member", host);
    await click(add);
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    await type(field("Staff code", dialog), "S-001");
    await type(field("Full name", dialog), "U Aung Naing");
    await type(field("Position", dialog), "Driver");
    await type(field("Phone", dialog), "09 400 000 011");
    await click(button("Save", dialog));

    await waitUntil(() => expect(document.body.querySelector('[role="dialog"]')).toBeNull());
    const status = Array.from(host.querySelectorAll('[role="status"]')).map((el) => el.textContent);
    expect(status).toContain("Added U Aung Naing.");
    expect(document.activeElement).toBe(add);
  });
});
