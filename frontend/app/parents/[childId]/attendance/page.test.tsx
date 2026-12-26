import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "../../_lib/text.en.json";
import my from "../../_lib/text.my.review.json";

import AttendancePage from "./page";

const locale = vi.hoisted(() => ({ current: "en" }));
vi.mock("next-intl/server", () => ({ getLocale: async () => locale.current }));

async function render(childId: string, month?: string | string[], language = "en") {
  locale.current = language;
  const page = await AttendancePage({
    params: Promise.resolve({ childId }),
    searchParams: Promise.resolve({ month }),
  });
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <NextIntlClientProvider locale={language} messages={{}}>
      {page}
    </NextIntlClientProvider>,
  );
  const control = (name: string) =>
    [...host.querySelectorAll("a, button")].find((element) => element.textContent === name);
  return { host, control };
}

describe("attendance page", () => {
  it("shows the summary, and says that late counts as attended", async () => {
    const { host } = await render("s-1001", "2026-12");
    expect(host.textContent).toContain("December 2026");
    expect(host.textContent).toContain("90%");
    expect(host.textContent).toContain(en.attendance.lateCounts);
    expect(host.textContent).toContain(en.attendance.excusedDoesNotCount);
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

  it("compares the month with the school minimum, and warns in words", async () => {
    const good = (await render("s-1001", "2026-12")).host.textContent;
    expect(good).toContain("School minimum: 75%");
    expect(good).not.toContain(en.attendance.belowMinimum);

    const low = (await render("s-1002", "2026-11")).host.textContent;
    expect(low).toContain("70%");
    expect(low).toContain("School minimum: 75%");
    expect(low).toContain(en.attendance.belowMinimum);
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
    expect(control(en.attendance.previousMonth)?.getAttribute("href")).toBe(
      "/parents/s-1001/attendance?month=2026-11",
    );
    expect(control(en.attendance.nextMonth)?.tagName).toBe("BUTTON");
    expect(control(en.attendance.nextMonth)?.hasAttribute("disabled")).toBe(true);
  });

  it("explains a month without records", async () => {
    const { host, control } = await render("s-1001", "2026-10");
    expect(host.textContent).toContain("There are no attendance records for October 2026.");
    expect(host.querySelector("table")).toBeNull();
    expect(host.textContent).not.toContain("%");
    expect(control(en.attendance.nextMonth)?.getAttribute("href")).toContain("month=2026-11");
  });

  it("is view-only", async () => {
    const { host } = await render("s-1001");
    expect(host.querySelector("form, input, select, textarea")).toBeNull();
  });

  it("is translated into Burmese", async () => {
    const { host } = await render("s-1001", "2026-12", "my");
    expect(host.querySelector("h1")?.textContent).toBe(my.attendance.title);
    expect(host.textContent).toContain(my.attendance.lateCounts);
    expect(host.textContent).toContain(my.attendanceStatus.absent);
  });

  it("refuses a child who is not linked", async () => {
    await expect(render("s-1003", "2026-12")).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  });
});
