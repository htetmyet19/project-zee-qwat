// The Attendance tab's Month view, driven with a real QueryClient, a fetch that
// answers by path and method, and a next/navigation mock that follows the URL:
// the figures per person, the month picker, closing a month after a confirm,
// why a month can't be closed yet, a close refusal and the empty month. The
// last test renders the whole Attendance tab for the Day / Month switch. Today
// is fixed at 2026-12-28 in Asia/Yangon.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { DaySheet, MonthRow, MonthView as MonthViewData, StaffBrief } from "@/types/staff";

import { AttendanceTab } from "./AttendanceTab";
import { MonthView } from "./MonthView";
import { UnsavedGuardProvider } from "./unsaved-guard";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/faculty"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MONTH_PATH = "/api/admin/staff-attendance/month/";
const CLOSE_PATH = "/api/admin/staff-attendance/month/close/";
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

const teacherFigures: MonthRow = { staff: teacher, present: 19, late: 1, absent: 0, leave: 1, marked: 21, gaps: 0 };
const driverFigures: MonthRow = { staff: driver, present: 18, late: 0, absent: 1, leave: 0, marked: 19, gaps: 2 };

function november(overrides: Partial<MonthViewData> = {}): MonthViewData {
  return {
    year: 2026,
    month: 11,
    closed: false,
    closed_at: null,
    closed_by: null,
    can_close: true,
    school_days_marked: 21,
    rows: [teacherFigures, driverFigures],
    ...overrides,
  };
}

const closedNovember = november({
  closed: true,
  can_close: false,
  closed_at: "2026-12-28T04:00:00Z",
  closed_by: { id: 1, full_name: "Daw Thandar Win" },
});

const today: DaySheet = {
  date: "2026-12-28",
  month_closed: false,
  rows: [{ staff: teacher, status: null, note: "", marked_by: null, updated_at: null }],
};

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/**
 * GET month/ answers `month(year, month)`; POST month/close/ answers `close`,
 * or by default closed November, which later GETs then answer too (the
 * refetch after a close sees it, as on the server); GET day/ answers today's
 * sheet.
 */
function stubApi({
  month = () => november(),
  close,
}: {
  month?: (year: number, month: number) => MonthViewData;
  close?: () => Promise<Response>;
} = {}) {
  let closedNow = false;
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const [path, query = ""] = url.split("?");
    const method = init?.method ?? "GET";
    if (path === MONTH_PATH && method === "GET") {
      const params = new URLSearchParams(query);
      return json(200, closedNow ? closedNovember : month(Number(params.get("year")), Number(params.get("month"))));
    }
    if (path === CLOSE_PATH && method === "POST") {
      if (close) return close();
      closedNow = true;
      return json(200, closedNovember);
    }
    if (path === DAY_PATH && method === "GET") return json(200, today);
    return json(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function monthGets(fetchMock: ReturnType<typeof stubApi>): string[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => url.startsWith(MONTH_PATH) && !url.startsWith(CLOSE_PATH) && (init?.method ?? "GET") === "GET")
    .map(([url]) => url);
}

function closePosts(fetchMock: ReturnType<typeof stubApi>): unknown[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => url === CLOSE_PATH && init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)));
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T10:00:00+06:30"));
  document.cookie = "csrftoken=test-token";
  setTestUrl("/admin/faculty", "?tab=attendance&view=month&year=2026&month=11");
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

async function render(view: "month" | "tab" = "month") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
          <UnsavedGuardProvider>{view === "month" ? <MonthView /> : <AttendanceTab />}</UnsavedGuardProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

/** A fresh root, for a second render in one test. */
function remount() {
  act(() => root.unmount());
  root = createRoot(host);
}

function buttons(name: string, within: ParentNode = document.body): HTMLButtonElement[] {
  return Array.from(within.querySelectorAll("button")).filter((b) => b.textContent?.trim() === name);
}

/** A button on the page (dialogs render in a portal), by its text. */
function button(name: string, within: ParentNode = document.body): HTMLButtonElement {
  const found = buttons(name, within)[0];
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

/** The page's own "Close month" button, not the dialog's. */
function closeButton(): HTMLButtonElement {
  return button("Close month", host);
}

async function press(target: HTMLButtonElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

/** Whether some element's whole text is exactly `text`. */
function hasExactText(text: string, within: ParentNode = host): boolean {
  return Array.from(within.querySelectorAll("*")).some((el) => el.textContent?.trim() === text);
}

function headers(): string[] {
  return Array.from(host.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
}

function rowCells(name: string): string[] {
  const row = Array.from(host.querySelectorAll("tbody tr")).find((tr) => tr.textContent?.includes(name));
  if (!row) throw new Error(`No row "${name}"`);
  return Array.from(row.querySelectorAll("td")).map((td) => td.textContent?.trim() ?? "");
}

function statusTexts(): string[] {
  return Array.from(host.querySelectorAll('[role="status"]')).map((el) => el.textContent?.trim() ?? "");
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[role="dialog"]');
}

describe("Month view", () => {
  it("shows the month's figures per person", async () => {
    const fetchMock = stubApi();
    await render();

    expect(monthGets(fetchMock)).toEqual([`${MONTH_PATH}?year=2026&month=11`]);
    expect(hasExactText("November 2026")).toBe(true);
    expect(hasExactText("Open")).toBe(true);
    expect(host.textContent).toContain("School days marked: 21");
    expect(headers()).toEqual(["Name", "Present", "Late", "Absent", "On leave", "Gaps"]);
    expect(rowCells("U Aung Naing")).toEqual(["U Aung Naing", "18", "0", "1", "0", "2"]);
    expect(rowCells("Daw Hnin Wai")).toEqual(["Daw Hnin Wai", "19", "1", "0", "1", "0"]);
    expect(closeButton().disabled).toBe(false);
  });

  it("defaults to the current month and stops at it", async () => {
    setTestUrl("/admin/faculty", "?tab=attendance&view=month");
    const fetchMock = stubApi({
      month: (year, month) => november({ year, month, can_close: month !== 12 }),
    });
    await render();

    expect(monthGets(fetchMock)).toEqual([`${MONTH_PATH}?year=2026&month=12`]);
    expect(hasExactText("December 2026")).toBe(true);
    expect(button("Next month").disabled).toBe(true);

    await press(button("Previous month"));
    expect(monthGets(fetchMock)).toContain(`${MONTH_PATH}?year=2026&month=11`);
    expect(window.location.search).toContain("year=2026&month=11");
    expect(hasExactText("November 2026")).toBe(true);
    expect(button("Next month").disabled).toBe(false);

    // Back to the current month: the default stays out of the URL.
    await press(button("Next month"));
    expect(window.location.search).toBe("?tab=attendance&view=month");
  });

  it("falls back to the current month for a future month in the URL", async () => {
    setTestUrl("/admin/faculty", "?tab=attendance&view=month&year=2027&month=1");
    const fetchMock = stubApi({ month: (year, month) => november({ year, month }) });
    await render();

    expect(monthGets(fetchMock)).toEqual([`${MONTH_PATH}?year=2026&month=12`]);
  });

  it("closes a month after a confirm", async () => {
    const fetchMock = stubApi();
    await render();

    await press(closeButton());
    const box = dialog()!;
    expect(box.textContent).toContain("Close November 2026?");
    expect(box.textContent).toContain("1 person has gaps.");
    expect(box.textContent).toContain("Payroll will read these figures.");
    expect(box.textContent).toContain("After you close it, this month's attendance can't change.");

    await press(button("Close month", box));

    expect(closePosts(fetchMock)).toEqual([{ year: 2026, month: 11 }]);
    expect(dialog()).toBeNull();
    expect(hasExactText("Closed")).toBe(true);
    expect(host.textContent).toContain("Closed by Daw Thandar Win on Dec 28, 2026");
    expect(statusTexts()).toContain("November 2026 is closed.");
    expect(buttons("Close month", host)).toHaveLength(0);

    // With nobody's gaps, the dialog says everyone is marked.
    remount();
    stubApi({ month: () => november({ rows: [teacherFigures, { ...driverFigures, gaps: 0 }] }) });
    await render();
    await press(closeButton());
    expect(dialog()?.textContent).toContain("Everyone is marked on every school day.");
    expect(dialog()?.textContent).not.toContain("has gaps");
  });

  it("explains why a month can't be closed yet", async () => {
    setTestUrl("/admin/faculty", "?tab=attendance&view=month");
    stubApi({ month: () => november({ month: 12, can_close: false, school_days_marked: 19 }) });
    await render();

    expect(closeButton().disabled).toBe(true);
    expect(host.textContent).toContain("You can close a month on its last day or later.");
    expect(host.textContent).not.toContain("Nothing is marked in this month yet.");

    remount();
    setTestUrl("/admin/faculty", "?tab=attendance&view=month&year=2026&month=10");
    const zeros: MonthRow = { staff: teacher, present: 0, late: 0, absent: 0, leave: 0, marked: 0, gaps: 0 };
    stubApi({ month: () => november({ month: 10, can_close: false, school_days_marked: 0, rows: [zeros] }) });
    await render();

    expect(rowCells("Daw Hnin Wai")).toEqual(["Daw Hnin Wai", "0", "0", "0", "0", "0"]);
    expect(closeButton().disabled).toBe(true);
    expect(host.textContent).toContain("Nothing is marked in this month yet.");
    expect(host.textContent).not.toContain("You can close a month on its last day or later.");
  });

  it("shows a close refusal", async () => {
    stubApi({ close: () => json(400, { detail: "This month is already closed." }) });
    await render();

    await press(closeButton());
    await press(button("Close month", dialog()!));

    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe("This month is already closed.");
    expect(dialog()).not.toBeNull();
  });

  it("guides to the Day sheet for an empty month", async () => {
    stubApi({ month: () => november({ rows: [], can_close: false, school_days_marked: 0 }) });
    await render();

    expect(host.textContent).toContain("Mark today's attendance");
    expect(host.querySelector("table")).toBeNull();
    await press(button("Open today's sheet"));
    expect(window.location.search).toBe("?tab=attendance");
  });

  it("switching to Month with unsaved changes asks first", async () => {
    setTestUrl("/admin/faculty", "?tab=attendance");
    stubApi();
    await render("tab");

    expect(button("Day").getAttribute("aria-pressed")).toBe("true");
    expect(button("Month").getAttribute("aria-pressed")).toBe("false");
    await press(button("Mark the rest present"));
    await press(button("Month"));

    expect(dialog()?.textContent).toContain("Discard unsaved changes?");
    await press(button("Keep editing"));
    expect(dialog()).toBeNull();
    expect(window.location.search).toBe("?tab=attendance");
    expect(button("Day").getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).toContain("1 change not saved");

    await press(button("Month"));
    await press(button("Discard changes"));
    expect(window.location.search).toBe("?tab=attendance&view=month");
    expect(button("Month").getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).toContain("School days marked: 21");

    // Nothing staged on the Month view: back to Day at once.
    await press(button("Day"));
    expect(dialog()).toBeNull();
    expect(window.location.search).toBe("?tab=attendance");
  });
});
