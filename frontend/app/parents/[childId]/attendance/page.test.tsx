import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { type Language, renderIn } from "../../_lib/test-intl";

import AttendancePage from "./page";

vi.mock("next-intl/server", async () => (await import("../../_lib/test-intl")).intlServer);

async function render(childId: string, month?: string | string[], language: Language = "en") {
  const host = await renderIn(language, () =>
    AttendancePage({ params: Promise.resolve({ childId }), searchParams: Promise.resolve({ month }) }),
  );
  const control = (name: string) =>
    [...host.querySelectorAll("a, button")].find((element) => element.textContent === name);
  const card = (title: string) =>
    [...host.querySelectorAll("section")].find((section) => section.querySelector("h2")?.textContent === title);
  return { host, control, card };
}

describe("attendance page", () => {
  it("shows the summary, and says that late counts as attended", async () => {
    const { host } = await render("s-1001", "2026-12");
    expect(host.textContent).toContain("December 2026");
    expect(host.textContent).toContain("90%");
    expect(host.textContent).toContain(en.parents.attendance.lateCounts);
    expect(host.textContent).toContain(en.parents.attendance.excusedDoesNotCount);
    const counts = [...host.querySelectorAll("dl > div")].map((row) => [
      row.querySelector("dt")!.textContent,
      row.querySelector("dd")!.textContent,
    ]);
    expect(counts).toEqual([
      ["Present", "17"],
      ["Late", "1"],
      ["Absent", "1"],
      ["Excused", "1"],
    ]);
  });

  it("compares the year so far with the school minimum, never a single month", async () => {
    // 68% in November, but 93% over the year.
    const { card } = await render("s-1002", "2026-11");
    const year = card(en.parents.attendance.yearSoFar)!.textContent;
    expect(year).toContain("93%");
    expect(year).toContain("136 of 146 school days");
    expect(year).toContain("School minimum: 75%");
    expect(year).not.toContain(en.parents.attendance.belowMinimum);

    const month = card(en.parents.attendance.summary)!.textContent;
    expect(month).toContain("68%");
    expect(month).not.toContain("minimum");
  });

  it("writes the status of every day in words, newest first", async () => {
    const { host } = await render("s-1002", "2026-12");
    const rows = [...host.querySelectorAll("tbody tr")].map((row) => row.textContent);
    expect(rows).toHaveLength(20);
    expect(rows[0]).toMatch(/30 Dec.*Late$/);
    expect(rows.every((row) => /(Present|Late|Absent|Excused)$/.test(row!))).toBe(true);
  });

  it("links to months with records and disables the rest", async () => {
    const { control } = await render("s-1001", "2026-12");
    expect(control(en.parents.attendance.previousMonth)?.getAttribute("href")).toBe(
      "/parents/s-1001/attendance?month=2026-11",
    );
    expect(control(en.parents.attendance.nextMonth)?.tagName).toBe("BUTTON");
    expect(control(en.parents.attendance.nextMonth)?.hasAttribute("disabled")).toBe(true);
  });

  it("explains a month without records, and still shows the year", async () => {
    const { host, control, card } = await render("s-1001", "2026-05");
    expect(host.textContent).toContain("There are no attendance records for May 2026.");
    expect(host.querySelector("table")).toBeNull();
    expect(card(en.parents.attendance.summary)).toBeUndefined();
    expect(card(en.parents.attendance.yearSoFar)!.textContent).toContain("95%");
    expect(control(en.parents.attendance.nextMonth)?.getAttribute("href")).toContain("month=2026-06");
  });

  it("is view-only", async () => {
    const { host } = await render("s-1001");
    expect(host.querySelector("form, input, select, textarea")).toBeNull();
  });

  it("is translated into Burmese", async () => {
    const { host } = await render("s-1001", "2026-12", "my");
    expect(host.querySelector("h1")?.textContent).toBe(my.parents.attendance.title);
    expect(host.textContent).toContain(my.parents.attendance.lateCounts);
    expect(host.textContent).toContain(my.parents.attendanceStatus.absent);
  });

  it("refuses a child who is not linked", async () => {
    await expect(render("s-1003", "2026-12")).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  });
});
