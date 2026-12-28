// The staff form: add (with "Fill from a login"), edit (PATCH), the login link
// and unlink, delete behind its own confirm, and the server's refusals in the
// UI language on their fields.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { StaffAccountOption, StaffMember } from "@/types/staff";

import { StaffFormModal } from "./StaffFormModal";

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

const option: StaffAccountOption = { id: 9, full_name: "E2E Teacher", email: "t@e2e.test", phone: "09 555", role: "faculty" };

type Answer = { status: number; body?: unknown };
type Call = { path: string; method: string; body: unknown };

function respond({ status, body }: Answer): Promise<Response> {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }));
}

/** Answers by method and path; `answers` overrides the defaults with a queue per route. */
function stubApi(answers: Record<string, Answer[]> = {}, options: StaffAccountOption[] = []) {
  const calls: Call[] = [];
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.split("?")[0];
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ path, method, body });
    const queued = answers[`${method} ${path}`];
    if (queued && queued.length > 0) return respond(queued.length > 1 ? queued.shift()! : queued[0]);
    if (method === "GET" && path === "/api/admin/staff/account-options/") return respond({ status: 200, body: options });
    if (method === "POST" && path === "/api/admin/staff/") return respond({ status: 201, body: driver });
    if (method === "PATCH" && path === "/api/admin/staff/1/") return respond({ status: 200, body: driver });
    if (method === "POST" && path === "/api/admin/staff/1/link-account/")
      return respond({
        status: 200,
        body: { ...driver, user: { id: 9, email: "t@e2e.test", full_name: "E2E Teacher", role: "faculty", is_active: true } },
      });
    if (method === "POST" && path === "/api/admin/staff/1/unlink-account/") return respond({ status: 200, body: driver });
    if (method === "DELETE" && path === "/api/admin/staff/1/") return respond({ status: 204 });
    if (path.startsWith("/api/admin/staff")) return respond({ status: 200, body: { count: 0, next: null, previous: null, results: [] } });
    return respond({ status: 404, body: { detail: "Not found." } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    calls,
    sent: (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path),
  };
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

async function renderModal(staff: StaffMember | null, locale: "en" | "my" = "en") {
  const onDone = vi.fn();
  const onOpenChange = vi.fn();
  const returnFocusTo = createRef<HTMLElement>();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "my" ? my : en} timeZone="Asia/Yangon">
          <StaffFormModal staff={staff} open onOpenChange={onOpenChange} onDone={onDone} returnFocusTo={returnFocusTo} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return { onDone, onOpenChange };
}

function dialog(): HTMLElement {
  const found = document.body.querySelector<HTMLElement>('[role="dialog"]');
  if (!found) throw new Error("No dialog");
  return found;
}

function button(name: string): HTMLButtonElement {
  const found = Array.from(dialog().querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

function hasButton(name: string): boolean {
  return Array.from(dialog().querySelectorAll("button")).some((b) => b.textContent?.trim() === name);
}

/** The control whose label starts with `label` (labels may add "(optional)"). */
function field<T extends HTMLElement = HTMLInputElement>(label: string): T {
  const found = Array.from(dialog().querySelectorAll("label")).find((l) => {
    const text = l.textContent?.trim() ?? "";
    return text === label || text.startsWith(`${label}(`) || text.startsWith(`${label} (`);
  });
  const id = found?.getAttribute("for");
  const control = id ? document.getElementById(id) : null;
  if (!control) throw new Error(`No field "${label}"`);
  return control as T;
}

/** The error text shown for a control (aria-describedby's error element). */
function errorOf(control: HTMLElement): string | undefined {
  const ids = control.getAttribute("aria-describedby")?.split(" ") ?? [];
  const errorId = ids.find((id) => id.endsWith("-error"));
  return errorId ? document.getElementById(errorId)?.textContent ?? undefined : undefined;
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function choose(select: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

function optionValue(select: HTMLSelectElement, text: string): string {
  const found = Array.from(select.options).find((o) => o.textContent?.trim() === text);
  if (!found) throw new Error(`No option "${text}"`);
  return found.value;
}

async function fillRequired() {
  await type(field("Staff code"), "S-001");
  await type(field("Full name"), "U Aung Naing");
  await type(field("Position"), "Driver");
  const staffType = field<HTMLSelectElement>("Staff type");
  await choose(staffType, optionValue(staffType, "Non-teaching staff"));
  await type(field("Phone"), "၀၉ ၄၀၀ ၀၀၀ ၀၁၁");
}

describe("StaffFormModal", () => {
  it("adds a staff member with today as the joined date", async () => {
    const api = stubApi();
    const { onDone } = await renderModal(null);

    expect(dialog().textContent).toContain("Add staff member");
    expect(field("Joined date").value).toBe("2026-12-28");
    await fillRequired();
    await click(button("Save"));

    const posts = api.sent("POST", "/api/admin/staff/");
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toEqual({
      staff_code: "S-001",
      full_name: "U Aung Naing",
      name_my: "",
      position: "Driver",
      position_my: "",
      staff_type: "non_teaching",
      joined_on: "2026-12-28",
      left_on: null,
      phone: "09 400 000 011",
      email: "",
      address: "",
      is_active: true,
      user: null,
    });
    expect(onDone).toHaveBeenCalledWith({ kind: "added", name: "U Aung Naing" });
  });

  it("shows field errors before sending", async () => {
    const api = stubApi();
    await renderModal(null);

    await click(button("Save"));
    expect(errorOf(field("Staff code"))).toBe("Fill this in.");

    await fillRequired();
    await type(field("Last working day"), "2026-12-01");
    await click(button("Save"));
    expect(errorOf(field("Last working day"))).toBe("The last working day can't be before the joined date.");
    expect(api.sent("POST", "/api/admin/staff/")).toHaveLength(0);
  });

  it("fills from a login and links it on save", async () => {
    // The first save is refused, so the form stays open for the second.
    const api = stubApi(
      { "POST /api/admin/staff/": [{ status: 400, body: { staff_code: ["Staff code T-009 is already used."] } }, { status: 201, body: driver }] },
      [option],
    );
    await renderModal(null);

    const picker = field<HTMLSelectElement>("Fill from a login");
    await choose(picker, optionValue(picker, "E2E Teacher · t@e2e.test · Faculty"));
    expect(field("Full name").value).toBe("E2E Teacher");
    expect(field("Phone").value).toBe("09 555");
    expect(field("Email").value).toBe("t@e2e.test");

    await type(field("Staff code"), "T-009");
    await type(field("Position"), "Teacher");
    await click(button("Save"));
    expect(api.sent("POST", "/api/admin/staff/")[0].body).toMatchObject({ full_name: "E2E Teacher", user: 9 });

    await choose(picker, optionValue(picker, "No login"));
    expect(field("Full name").value).toBe("E2E Teacher");
    await click(button("Save"));
    const posts = api.sent("POST", "/api/admin/staff/");
    expect(posts).toHaveLength(2);
    expect(posts[1].body).toMatchObject({ full_name: "E2E Teacher", phone: "09 555", email: "t@e2e.test", user: null });
  });

  it("shows the server's refusal in Burmese on its field", async () => {
    stubApi({ "POST /api/admin/staff/": [{ status: 400, body: { staff_code: ["Staff code S-001 is already used."] } }] });
    await renderModal(null, "my");

    await type(field(my.admin.staff.form.staffCode), "S-001");
    await type(field(my.admin.staff.form.fullName), "U Aung Naing");
    await type(field(my.admin.staff.form.position), "Driver");
    await type(field(my.admin.staff.form.phone), "၀၉ ၄၀၀ ၀၀၀ ၀၁၁");
    await click(button(my.admin.staff.form.save));

    expect(errorOf(field(my.admin.staff.form.staffCode))).toBe("ဝန်ထမ်းကုဒ် S-001 ကို အသုံးပြုပြီးဖြစ်ပါသည်။");
  });

  it("edits with PATCH and shows a date refusal with the date formatted", async () => {
    const api = stubApi({
      "PATCH /api/admin/staff/1/": [
        {
          status: 400,
          body: { joined_on: ["The joined date can't be after this person's first attendance mark (2026-11-03)."] },
        },
        { status: 400, body: { left_on: ["November 2026 is closed. Its attendance can't change."] } },
      ],
    });
    await renderModal(driver);

    expect(dialog().textContent).toContain("Edit U Aung Naing");
    expect(field("Staff code").value).toBe("S-001");
    await type(field("Joined date"), "2026-11-10");
    await click(button("Save"));

    const patches = api.sent("PATCH", "/api/admin/staff/1/");
    expect(patches).toHaveLength(1);
    expect(patches[0].body).not.toHaveProperty("user");
    expect(patches[0].body).toMatchObject({ joined_on: "2026-11-10", staff_code: "S-001" });
    expect(errorOf(field("Joined date"))).toBe(
      "The joined date can't be after this person's first attendance mark (Nov 3, 2026).",
    );

    await type(field("Last working day"), "2026-11-20");
    await click(button("Save"));
    expect(errorOf(field("Last working day"))).toBe("November 2026 is closed. Its attendance can't change.");
  });

  it("links and unlinks a login from the edit form", async () => {
    const api = stubApi(
      {
        "POST /api/admin/staff/1/link-account/": [
          { status: 400, body: { detail: "This login is already linked to another staff member." } },
          {
            status: 200,
            body: {
              ...driver,
              user: { id: 9, email: "t@e2e.test", full_name: "E2E Teacher", role: "faculty", is_active: true },
            },
          },
        ],
      },
      [option],
    );
    await renderModal(driver);

    expect(dialog().textContent).toContain("No login is linked.");
    await click(button("Link a login"));
    const picker = field<HTMLSelectElement>("Choose a login");
    await choose(picker, optionValue(picker, "E2E Teacher · t@e2e.test · Faculty"));
    await click(button("Link"));
    expect(dialog().textContent).toContain("This login is already linked to another staff member.");

    await click(button("Link"));
    const links = api.sent("POST", "/api/admin/staff/1/link-account/");
    expect(links).toHaveLength(2);
    expect(links[1].body).toEqual({ user: 9 });
    expect(dialog().textContent).toContain("t@e2e.test · Faculty");
    expect(hasButton("Unlink")).toBe(true);

    await click(button("Unlink"));
    expect(api.sent("POST", "/api/admin/staff/1/unlink-account/")).toHaveLength(1);
    expect(dialog().textContent).toContain("No login is linked.");
  });

  it("deletes after a confirm", async () => {
    const api = stubApi();
    const { onDone } = await renderModal(driver);

    await click(button("Delete"));
    expect(dialog().textContent).toContain("Delete U Aung Naing?");
    expect(api.sent("DELETE", "/api/admin/staff/1/")).toHaveLength(0);

    await click(button("Delete staff member"));
    expect(api.sent("DELETE", "/api/admin/staff/1/")).toHaveLength(1);
    expect(onDone).toHaveBeenCalledWith({ kind: "deleted", name: "U Aung Naing" });
  });

  it("explains a blocked delete", async () => {
    stubApi({
      "DELETE /api/admin/staff/1/": [
        {
          status: 400,
          body: {
            detail: "Can't delete this staff member. It is still used by: staff attendance (34).",
            used_by: { staffattendance: 34 },
          },
        },
      ],
    });
    const { onDone, onOpenChange } = await renderModal(driver);

    await click(button("Delete"));
    await click(button("Delete staff member"));
    expect(dialog().textContent).toContain(
      "This staff member has 34 attendance marks, so the record can't be deleted. Make them inactive instead.",
    );
    expect(dialog().textContent).not.toContain("staffattendance");
    expect(onDone).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("sends one request when Save is pressed twice", async () => {
    const api = stubApi();
    await renderModal(null);

    await fillRequired();
    const save = button("Save");
    await act(async () => {
      save.click();
      save.click();
    });
    await flush();
    expect(api.sent("POST", "/api/admin/staff/")).toHaveLength(1);
  });
});
