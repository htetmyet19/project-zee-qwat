import { describe, expect, it } from "vitest";

import { getChild, getChildren, getDashboard } from "./data";
import { pathForChild } from "./nav";
import { CHILDREN, LINKED_CHILD_IDS } from "./sample-data";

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
    });
  });

  it("works out the balance from invoices and payments", async () => {
    expect((await getDashboard("s-1001")).fees).toEqual({
      balance: 460000,
      overdue: 400000,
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

describe("pathForChild", () => {
  it("keeps the section but not a page that belongs to the old child", () => {
    expect(pathForChild("/parents/s-1001", "s-1002")).toBe("/parents/s-1002");
    expect(pathForChild("/parents/s-1001/attendance", "s-1002")).toBe("/parents/s-1002/attendance");
    expect(pathForChild("/parents/s-1001/fees/receipts/p-1", "s-1002")).toBe("/parents/s-1002/fees");
  });
});
