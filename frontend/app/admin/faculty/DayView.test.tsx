// The Attendance tab's Day sheet, driven with a real QueryClient, a fetch that
// answers by path and method, and a next/navigation mock that follows the URL:
// the sheet for today, staged marks and "Mark the rest present", saving only
// the changes, per-row and whole-save refusals, the closed month, the date in
// the URL, the unsaved-changes guard on the date, the empty state and the note
// limit. Today is fixed at 2026-12-28 in Asia/Yangon.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatMonth } from "@/lib/staff-helpers";
import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { DayEntry, DayRow, DaySheet, StaffBrief } from "@/types/staff";

import { DayView } from "./DayView";
import { UnsavedGuardProvider } from "./unsaved-guard";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/faculty"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY_PATH = "/api/admin/staff-attendance/day/";

const teacher: StaffBrief = {
  id: 11,
  staff_code: "T-001",
  full_name: "Daw Hnin Wai",
  name_my: "",
  position: "Teacher",
  position_my: "",
  staff_type: "teaching",
  is_active: true,
};

const driver: StaffBrief = {
  id: 12,
  staff_code: "S-001",
  full_name: "U Aung Naing",
  name_my: "ဦးအောင်နိုင်",
  position: "Driver",
  position_my: "ယာဉ်မောင်း",
  staff_type: "non_teaching",
  is_active: true,
};

const teacherRow: DayRow = { staff: teacher, status: null, note: "", marked_by: null, updated_at: null };

const driverRow: DayRow = {
  staff: driver,
  status: "absent",
  note: "Flat tyre",
  marked_by: { id: 1, full_name: "Daw Thandar Win" },
  updated_at: "2026-12-28T02:00:00Z",
};

function sheet(overrides: Partial<DaySheet> = {}): DaySheet {
  return { date: "2026-12-28", month_closed: false, rows: [teacherRow, driverRow], ...overrides };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

type Answer = (body: unknown) => Promise<Response>;

/**
 * GET day/ answers the stored sheet for the asked date; PUT day/ answers `put`,
 * or by default applies the entries, stores the sheet (so the refetch after a
 * save sees it, as on the server) and answers it.
 */
function stubApi({ day = sheet(), put }: { day?: DaySheet; put?: Answer } = {}) {
  let stored = day;
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const [path, query = ""] = url.split("?");
    const method = init?.method ?? "GET";
    if (path === DAY_PATH && method === "GET") {
      const date = new URLSearchParams(query).get("date") ?? stored.date;
      return json(200, { ...stored, date });
    }
    if (path === DAY_PATH && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as { date: string; entries: DayEntry[] };
      if (put) return put(body);
      const rows = stored.rows.map((row) => {
        const entry = body.entries.find((e) => e.staff === row.staff.id);
        return entry ? { ...row, status: entry.status, note: entry.note } : row;
      });
      stored = { ...stored, date: body.date, rows };
      return json(200, stored);
    }
    return json(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function dayGets(fetchMock: ReturnType<typeof stubApi>): string[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => url.startsWith(DAY_PATH) && (init?.method ?? "GET") === "GET")
    .map(([url]) => url);
}

function dayPuts(fetchMock: ReturnType<typeof stubApi>): unknown[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => url.startsWith(DAY_PATH) && init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init?.body)));
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T10:00:00+06:30"));
  document.cookie = "csrftoken=test-token";
  setTestUrl("/admin/faculty", "?tab=attendance");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

async function flush() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function renderDay(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <UnsavedGuardProvider>
            <DayView />
          </UnsavedGuardProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

/** A button anywhere on the page (dialogs render in a portal), by its text. */
function button(name: string, within: ParentNode = document.body): HTMLButtonElement {
  const found = Array.from(within.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

function maybeButton(name: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
}

async function press(target: HTMLButtonElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

/** A person's group of four mark buttons, by its accessible name. */
function group(label: string): HTMLElement {
  const found = host.querySelector<HTMLElement>(`[role="group"][aria-label="${label}"]`);
  if (!found) throw new Error(`No group "${label}"`);
  return found;
}

/** The row (list item) holding a person's mark buttons. */
function rowOf(label: string): HTMLElement {
  return group(label).closest("li")!;
}

/** The form control whose <label> reads `label`. */
function field<T extends HTMLElement>(label: string): T {
  const found = Array.from(host.querySelectorAll("label")).find((el) => el.textContent?.trim() === label);
  if (!found) throw new Error(`No field "${label}"`);
  const control = document.getElementById(found.htmlFor);
  if (!control) throw new Error(`No control for "${label}"`);
  return control as T;
}

/** Sets an input's value the way a user does, so React sees the change. */
async function changeValue(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
}

function statusTexts(): string[] {
  return Array.from(host.querySelectorAll('[role="status"]')).map((el) => el.textContent?.trim() ?? "");
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[role="dialog"]');
}

const TEACHER = "Attendance for Daw Hnin Wai";
const DRIVER = "Attendance for U Aung Naing";

describe("Day sheet", () => {
  it("opens today's sheet with one row per person", async () => {
    const fetchMock = stubApi();
    await renderDay();

    expect(dayGets(fetchMock)).toEqual([`${DAY_PATH}?date=2026-12-28`]);
    const date = field<HTMLInputElement>("Date");
    expect(date.value).toBe("2026-12-28");
    expect(date.getAttribute("max")).toBe("2026-12-28");

    for (const label of [TEACHER, DRIVER]) {
      const names = Array.from(group(label).querySelectorAll("button")).map((b) => b.textContent?.trim());
      expect(names).toEqual(["Present", "Late", "Absent", "On leave"]);
    }
    expect(button("Absent", group(DRIVER)).getAttribute("aria-pressed")).toBe("true");
    expect(button("Present", group(DRIVER)).getAttribute("aria-pressed")).toBe("false");
    expect(button("Present", group(TEACHER)).getAttribute("aria-pressed")).toBe("false");
    expect(host.textContent).toContain("Flat tyre");
    expect(host.textContent).toContain("Marked by Daw Thandar Win");
    expect(rowOf(DRIVER).textContent).toContain("S-001");
    expect(rowOf(DRIVER).textContent).toContain("Driver");
  });

  it("shows counts and marks the rest present", async () => {
    stubApi();
    await renderDay();

    expect(host.textContent).toContain("Present: 0");
    expect(host.textContent).toContain("Absent: 1");
    expect(host.textContent).toContain("Not marked: 1");

    await press(button("Mark the rest present"));

    expect(button("Present", group(TEACHER)).getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).toContain("Not marked: 0");
    expect(host.textContent).toContain("1 change not saved");
    expect(button("Mark the rest present").disabled).toBe(true);
  });

  it("saves only the changes", async () => {
    const fetchMock = stubApi();
    await renderDay();
    expect(button("Save changes").disabled).toBe(true);

    await press(button("Mark the rest present"));
    await press(button("Absent", group(DRIVER)));
    expect(button("Absent", group(DRIVER)).getAttribute("aria-pressed")).toBe("false");
    await press(button("Add note", rowOf(TEACHER)));
    await changeValue(field<HTMLInputElement>("Note for Daw Hnin Wai"), "Late bus");
    await press(button("Save changes"));

    expect(dayPuts(fetchMock)).toEqual([
      {
        date: "2026-12-28",
        entries: [
          { staff: teacher.id, status: "present", note: "Late bus" },
          { staff: driver.id, status: null, note: "" },
        ],
      },
    ]);
    expect(statusTexts()).toContain("Saved the attendance for Dec 28, 2026.");
    expect(host.textContent).not.toContain("not saved");
    expect(button("Present", group(TEACHER)).getAttribute("aria-pressed")).toBe("true");
  });

  it("sends one request when Save is pressed twice", async () => {
    const fetchMock = stubApi();
    await renderDay();

    await press(button("Mark the rest present"));
    const save = button("Save changes");
    await act(async () => {
      save.click();
      save.click();
    });
    await flush();

    expect(dayPuts(fetchMock)).toHaveLength(1);
  });

  it("shows a row's refusal next to that row", async () => {
    stubApi({
      put: () =>
        json(400, {
          detail: "Nothing was saved. Fix the marked rows and try again.",
          rows: { [String(driver.id)]: "U Aung Naing is inactive. Reactivate them to mark a new day." },
        }),
    });
    await renderDay();

    await press(button("Late", group(DRIVER)));
    await press(button("Save changes"));

    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "Nothing was saved. Fix the marked rows and try again.",
    );
    expect(rowOf(DRIVER).textContent).toContain("Inactive. Reactivate them to mark a new day.");
    expect(rowOf(TEACHER).textContent).not.toContain("Inactive.");
    expect(button("Late", group(DRIVER)).getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).toContain("1 change not saved");
  });

  it("shows a whole-save refusal in Burmese", async () => {
    stubApi({ put: () => json(400, { detail: "November 2026 is closed. Its attendance can't change." }) });
    await renderDay("my");

    await press(button(my.admin.staff.day.markRest));
    await press(button(my.admin.staff.day.save));

    const expected = my.admin.staff.messages.monthClosed.replace("{month}", formatMonth(2026, 11, "my"));
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(expected);
  });

  it("fetches the sheet again after a refused save, so a month closed meanwhile shows as closed", async () => {
    const refusal = "December 2026 is closed. Its attendance can't change.";
    const fetchMock = stubApi({ put: () => json(400, { detail: refusal }) });
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      url.startsWith(DAY_PATH) && (init?.method ?? "GET") === "GET" && dayPuts(fetchMock).length > 0
        ? json(200, sheet({ month_closed: true }))
        : answer(url, init),
    );
    await renderDay();
    expect(dayGets(fetchMock)).toHaveLength(1);

    await press(button("Late", group(DRIVER)));
    await press(button("Save changes"));

    expect(dayGets(fetchMock)).toHaveLength(2);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(refusal);
    expect(statusTexts()).toContain("This month is closed. Its attendance can't change.");
    expect(maybeButton("Save changes")).toBeUndefined();
  });

  it("is read-only for a closed month", async () => {
    stubApi({ day: sheet({ month_closed: true }) });
    await renderDay();

    expect(statusTexts()).toContain("This month is closed. Its attendance can't change.");
    for (const label of [TEACHER, DRIVER]) {
      for (const b of Array.from(group(label).querySelectorAll("button"))) {
        expect(b.disabled).toBe(true);
      }
    }
    expect(maybeButton("Mark the rest present")).toBeUndefined();
    expect(maybeButton("Save changes")).toBeUndefined();
    expect(maybeButton("Add note")).toBeUndefined();
    expect(maybeButton("Edit note")).toBeUndefined();
    expect(host.textContent).toContain("Flat tyre");
  });

  it("falls back to today for a future or broken date in the URL", async () => {
    setTestUrl("/admin/faculty", "?tab=attendance&date=2026-12-30");
    let fetchMock = stubApi();
    await renderDay();
    expect(dayGets(fetchMock)).toEqual([`${DAY_PATH}?date=2026-12-28`]);
    expect(field<HTMLInputElement>("Date").value).toBe("2026-12-28");

    act(() => root.unmount());
    root = createRoot(host);
    setTestUrl("/admin/faculty", "?tab=attendance&date=junk");
    fetchMock = stubApi();
    await renderDay();
    expect(dayGets(fetchMock)).toEqual([`${DAY_PATH}?date=2026-12-28`]);

    act(() => root.unmount());
    root = createRoot(host);
    setTestUrl("/admin/faculty", "?tab=attendance&date=2026-02-31");
    fetchMock = stubApi();
    await renderDay();
    expect(dayGets(fetchMock)).toEqual([`${DAY_PATH}?date=2026-12-28`]);
  });

  it("asks before changing the date with unsaved changes", async () => {
    const fetchMock = stubApi();
    await renderDay();

    await press(button("Mark the rest present"));
    await changeValue(field<HTMLInputElement>("Date"), "2026-12-21");

    expect(dialog()?.textContent).toContain("Discard unsaved changes?");
    await press(button("Keep editing"));
    expect(dialog()).toBeNull();
    expect(field<HTMLInputElement>("Date").value).toBe("2026-12-28");
    expect(host.textContent).toContain("1 change not saved");
    expect(button("Present", group(TEACHER)).getAttribute("aria-pressed")).toBe("true");
    expect(dayGets(fetchMock)).toEqual([`${DAY_PATH}?date=2026-12-28`]);

    await changeValue(field<HTMLInputElement>("Date"), "2026-12-21");
    await press(button("Discard changes"));

    expect(dayGets(fetchMock)).toContain(`${DAY_PATH}?date=2026-12-21`);
    expect(window.location.search).toContain("date=2026-12-21");
    expect(field<HTMLInputElement>("Date").value).toBe("2026-12-21");
    expect(host.textContent).not.toContain("not saved");
    expect(button("Present", group(TEACHER)).getAttribute("aria-pressed")).toBe("false");

    // Nothing staged now: going back to today asks nothing and leaves the date out of the URL.
    await changeValue(field<HTMLInputElement>("Date"), "2026-12-28");
    expect(dialog()).toBeNull();
    expect(window.location.search).toBe("?tab=attendance");
  });

  it("guides to the Staff tab when nobody is on staff", async () => {
    stubApi({ day: sheet({ rows: [] }) });
    await renderDay();

    expect(host.textContent).toContain("No staff on this day");
    await press(button("Go to Staff"));
    expect(window.location.search).toBe("");
  });

  it("limits a note to 200 characters", async () => {
    stubApi();
    await renderDay();

    await press(button("Edit note", rowOf(DRIVER)));
    const note = field<HTMLInputElement>("Note for U Aung Naing");
    expect(note.value).toBe("Flat tyre");
    await changeValue(note, "x".repeat(201));

    expect(rowOf(DRIVER).textContent).toContain("Use 200 characters or fewer.");
    expect(button("Save changes").disabled).toBe(true);

    await changeValue(note, "x".repeat(200));
    expect(rowOf(DRIVER).textContent).not.toContain("Use 200 characters or fewer.");
    expect(button("Save changes").disabled).toBe(false);
  });
});
