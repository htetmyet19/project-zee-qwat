import { describe, expect, it } from "vitest";

import { getAttendance, getChild, getChildren, getDashboard } from "./data";
import { pathForChild } from "./nav";
import { CHILDREN, EXAMS, HOMEWORK, INVOICES, LESSONS, LINKED_CHILD_IDS, RESULTS } from "./sample-data";

const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
const BLOCKED = "s-1003";

describe("access to children", () => {
  it("lists only the linked children", async () => {
    expect((await getChildren()).map((child) => child.id)).toEqual(LINKED_CHILD_IDS);
  });

  it("has a real but unlinked child to test with", () => {
    expect(CHILDREN.some((child) => child.id === BLOCKED)).toBe(true);
    expect(LINKED_CHILD_IDS).not.toContain(BLOCKED);
  });

  it.each([BLOCKED, "s-9999", "", "S-1001"])("refuses %j with the same 404", async (childId) => {
    await expect(getChild(childId)).rejects.toMatchObject({ digest: NOT_FOUND });
    await expect(getDashboard(childId)).rejects.toMatchObject({ digest: NOT_FOUND });
    await expect(getAttendance(childId, "2026-12")).rejects.toMatchObject({ digest: NOT_FOUND });
  });
});

describe("high school sample data", () => {
  const SUBJECTS = ["Myanmar", "English", "Mathematics", "Physics", "Chemistry", "Biology"];

  it("uses Grades 10 and 11", () => {
    expect(CHILDREN.map((child) => [child.name, child.grade])).toEqual([
      ["Aung Myat", "Grade 11"],
      ["Su Myat Noe", "Grade 10"],
      ["Htet Arkar", "Grade 11"],
    ]);
  });

  it("uses the six high school subjects and the letters A to D", () => {
    const results = RESULTS.flatMap((result) => result.subjects);
    for (const { subject } of [...HOMEWORK, ...EXAMS, ...LESSONS, ...results]) {
      expect(SUBJECTS).toContain(subject);
    }
    expect(results.every((item) => /^[ABCD]$/.test(item.grade))).toBe(true);
  });

  it("has no college terms", () => {
    const text = JSON.stringify([CHILDREN, HOMEWORK, EXAMS, LESSONS, RESULTS, INVOICES]);
    expect(text).not.toMatch(/semester|credit|GPA|course/i);
  });
});

describe("dashboard", () => {
  it("counts late days as attended", async () => {
    // December so far: 20 school days, 1 late, 1 absent, 1 excused.
    const { attendance } = await getDashboard("s-1001");
    expect(attendance).toEqual({
      present: 17,
      late: 1,
      absent: 1,
      excused: 1,
      total: 20,
      attended: 18,
      rate: 90,
      minimumRate: 75,
      belowMinimum: false,
    });
  });

  it("works out the balance from invoices and payments", async () => {
    expect((await getDashboard("s-1001")).fees).toEqual({
      balance: 610000,
      overdue: 500000,
      nextDueDate: "2027-01-08",
    });
    expect((await getDashboard("s-1002")).fees).toEqual({ balance: 0, overdue: 0, nextDueDate: null });
  });

  it("shows pending homework and future exams only, soonest first", async () => {
    const { homework, exams } = await getDashboard("s-1001");
    expect(homework.map((item) => item.id)).toEqual(["h-1", "h-2", "h-3"]);
    expect(exams.map((exam) => exam.id)).toEqual(["e-1", "e-2", "e-3"]);
  });

  it("never shows unpublished results", async () => {
    expect((await getDashboard("s-1001")).latestResult?.id).toBe("r-1");
  });

  it("shows only the child's own and whole-school notices", async () => {
    const { notices } = await getDashboard("s-1002");
    expect(notices.map((notice) => notice.id)).toEqual(["n-1", "n-3", "n-4"]);
    expect(notices[0]).not.toHaveProperty("childIds");
  });
});

describe("attendance", () => {
  it("opens the latest month with records", async () => {
    const { month, previousMonth, nextMonth } = await getAttendance("s-1001");
    expect({ month, previousMonth, nextMonth }).toEqual({
      month: "2026-12",
      previousMonth: "2026-11",
      nextMonth: null,
    });
  });

  it("lists that month's records only, newest first", async () => {
    const { records } = await getAttendance("s-1001", "2026-11");
    const dates = records.map((record) => record.date);
    expect(dates[0]).toBe("2026-11-30");
    expect(dates).toEqual([...dates].sort().reverse());
    expect(dates.every((date) => date.startsWith("2026-11-"))).toBe(true);
    expect(records.every((record) => record.childId === "s-1001")).toBe(true);
  });

  it("gives the same summary as the dashboard", async () => {
    const { summary, records } = await getAttendance("s-1001", "2026-12");
    expect(summary).toEqual((await getDashboard("s-1001")).attendance);
    expect(summary.total).toBe(records.length);
  });

  it("stops at the first and last months with records", async () => {
    expect(await getAttendance("s-1001", "2026-11")).toMatchObject({
      previousMonth: null,
      nextMonth: "2026-12",
    });
  });

  it("is empty for a month without records, and leads back to one that has them", async () => {
    expect(await getAttendance("s-1001", "2026-10")).toMatchObject({
      month: "2026-10",
      records: [],
      summary: { total: 0, rate: null },
      previousMonth: null,
      nextMonth: "2026-11",
    });
    expect(await getAttendance("s-1001", "2027-02")).toMatchObject({
      records: [],
      previousMonth: "2026-12",
      nextMonth: null,
    });
  });

  it.each(["", "2026-13", "2026-1", "december", "2026-12-01"])(
    "ignores the invalid month %j",
    async (month) => {
      expect((await getAttendance("s-1001", month)).month).toBe("2026-12");
    },
  );
});

describe("pathForChild", () => {
  it("keeps the section but not a page that belongs to the old child", () => {
    expect(pathForChild("/parents/s-1001", "s-1002")).toBe("/parents/s-1002");
    expect(pathForChild("/parents/s-1001/attendance", "s-1002")).toBe("/parents/s-1002/attendance");
    expect(pathForChild("/parents/s-1001/fees/receipts/p-1", "s-1002")).toBe("/parents/s-1002/fees");
  });
});
