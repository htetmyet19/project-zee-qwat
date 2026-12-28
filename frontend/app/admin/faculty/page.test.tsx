// The Faculty page shell: the title, the two tabs, the tab in the URL, and the
// unsaved-changes guard on the tab switch. Tab contents are tested in their own
// files.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import { setTestUrl } from "@/test/url-navigation-mock";

import FacultyPage from "./page";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/faculty"),
);

// The Attendance tab, standing in for the Day view: with `dirtyOnMount` it
// reports staged changes as soon as it shows.
const attendance = vi.hoisted(() => ({ dirtyOnMount: false }));

vi.mock("./AttendanceTab", async () => {
  const { useEffect } = await import("react");
  const { useUnsavedGuard } = await import("./unsaved-guard");
  return {
    AttendanceTab: function AttendanceTabMock() {
      const { setDirty } = useUnsavedGuard();
      useEffect(() => {
        if (attendance.dirtyOnMount) setDirty(true);
      }, [setDirty]);
      return null;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/** Answers by path, so these tests keep passing once the real tabs fetch. */
function stubApi() {
  const fetchMock = vi.fn((url: string) => {
    const path = url.split("?")[0];
    if (path === "/api/admin/staff/") return json(200, { count: 0, next: null, previous: null, results: [] });
    if (path === "/api/admin/staff-attendance/day/") return json(200, { date: "2026-12-28", month_closed: false, rows: [] });
    return json(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  attendance.dirtyOnMount = false;
  setTestUrl("/admin/faculty");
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
          <FacultyPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function tabs(): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]'));
}

function tab(name: string): HTMLElement {
  const found = tabs().find((el) => el.textContent?.trim() === name);
  if (!found) throw new Error(`No tab "${name}"`);
  return found;
}

/** Radix tabs switch on a left-button mousedown, not click. */
async function activate(target: HTMLElement) {
  await act(async () => {
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await flush();
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[role="dialog"]');
}

describe("Faculty page shell", () => {
  it("shows the title and two tabs with Staff selected", async () => {
    stubApi();
    await renderPage();

    expect(host.querySelector("h1")?.textContent).toBe("Faculty and staff");
    expect(tabs().map((el) => el.textContent?.trim())).toEqual(["Staff", "Attendance"]);
    expect(tab("Staff").getAttribute("aria-selected")).toBe("true");
    expect(tab("Attendance").getAttribute("aria-selected")).toBe("false");
  });

  it("opens the tab named in the URL", async () => {
    setTestUrl("/admin/faculty", "?tab=attendance");
    stubApi();
    await renderPage();

    expect(tab("Attendance").getAttribute("aria-selected")).toBe("true");
    expect(tab("Staff").getAttribute("aria-selected")).toBe("false");
  });

  it("switching tabs writes the URL", async () => {
    stubApi();
    await renderPage();

    await activate(tab("Attendance"));
    expect(tab("Attendance").getAttribute("aria-selected")).toBe("true");
    expect(window.location.search).toBe("?tab=attendance");

    await activate(tab("Staff"));
    expect(tab("Staff").getAttribute("aria-selected")).toBe("true");
    expect(window.location.search).toBe("");
  });

  it("asks before leaving the Attendance tab with unsaved changes", async () => {
    attendance.dirtyOnMount = true;
    setTestUrl("/admin/faculty", "?tab=attendance");
    stubApi();
    await renderPage();

    await activate(tab("Staff"));
    expect(dialog()?.textContent).toContain("Discard unsaved changes?");
    expect(tab("Attendance").getAttribute("aria-selected")).toBe("true");
    expect(window.location.search).toBe("?tab=attendance");

    const discard = Array.from(document.body.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Discard changes",
    )!;
    await act(async () => {
      discard.click();
    });
    await flush();

    expect(dialog()).toBeNull();
    expect(tab("Staff").getAttribute("aria-selected")).toBe("true");
    expect(window.location.search).toBe("");
  });
});
