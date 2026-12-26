import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";

import { getAttendance, getChild, getChildren, getDashboard, getFees, getReceipt, toInvoiceView } from "./data";
import { parentsNav, pathForChild } from "./nav";
import {
  ATTENDANCE,
  CHILDREN,
  EXAMS,
  HOMEWORK,
  INVOICES,
  LESSONS,
  LINKED_CHILD_IDS,
  PAYMENTS,
  RESULTS,
} from "./sample-data";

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
    await expect(getFees(childId)).rejects.toMatchObject({ digest: NOT_FOUND });
    await expect(getReceipt(childId, "p-10")).rejects.toMatchObject({ digest: NOT_FOUND });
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

  it("records attendance from the first day of the school year, on school days only", () => {
    const dates = ATTENDANCE.filter((record) => record.childId === "s-1001").map((record) => record.date);
    expect(dates[0]).toBe("2026-06-01");
    expect(dates.at(-1)).toBe("2026-12-30");
    const weekends = dates.filter((date) => [0, 6].includes(new Date(date).getUTCDay()));
    expect(weekends).toEqual([]);
    for (const holiday of ["2026-07-29", "2026-10-26", "2026-10-27", "2026-11-23", "2026-11-24", "2026-12-04"]) {
      expect(dates).not.toContain(holiday);
    }
  });

  it("has no college terms", () => {
    const text = JSON.stringify([CHILDREN, HOMEWORK, EXAMS, LESSONS, RESULTS, INVOICES]);
    expect(text).not.toMatch(/semester|credit|GPA|course/i);
  });
});

describe("dashboard", () => {
  it("shows the school year so far, and this month beside it", async () => {
    const { attendance, attendanceThisMonth } = await getDashboard("s-1001");
    expect(attendance).toEqual({
      present: 134,
      late: 5,
      absent: 2,
      excused: 5,
      total: 146,
      attended: 139,
      rate: 95,
      minimumRate: 75,
      belowMinimum: false,
    });
    expect(attendanceThisMonth).toEqual({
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

  it("gives the same figures as the dashboard, with the same year on every month", async () => {
    const dashboard = await getDashboard("s-1001");
    const december = await getAttendance("s-1001", "2026-12");
    expect(december.summary).toEqual(dashboard.attendanceThisMonth);
    expect(december.summary.total).toBe(december.records.length);
    expect(december.year).toEqual(dashboard.attendance);
    expect((await getAttendance("s-1001", "2026-07")).year).toEqual(december.year);
  });

  it("does not warn about one bad month when the year is above the minimum", async () => {
    const { summary, year } = await getAttendance("s-1002", "2026-11");
    expect(summary).toMatchObject({ attended: 13, total: 19, rate: 68 });
    expect(year).toMatchObject({ attended: 136, total: 146, rate: 93, belowMinimum: false });
  });

  it("goes back month by month to June, when the school year starts", async () => {
    const months: string[] = [];
    for (let month: string | null = "2026-12"; month; month = (await getAttendance("s-1001", month)).previousMonth) {
      months.push(month);
    }
    expect(months).toEqual(["2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06"]);
  });

  it("is empty for a month without records, and leads back to one that has them", async () => {
    expect(await getAttendance("s-1001", "2026-05")).toMatchObject({
      month: "2026-05",
      records: [],
      summary: { total: 0, rate: null },
      year: { total: 146 },
      previousMonth: null,
      nextMonth: "2026-06",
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

describe("invoice status", () => {
  const invoice = { ...INVOICES[0], amount: 1000, dueDate: "2026-12-15" };
  const status = (paid: number, today: string) => {
    const payments = paid > 0 ? [{ ...PAYMENTS[0], invoiceId: invoice.id, amount: paid }] : [];
    const view = toInvoiceView(invoice, payments, today);
    return [view.status, view.overdue, view.paid, view.remaining];
  };

  it("is paid, partly paid or unpaid, and separately overdue", () => {
    expect(status(1000, "2026-12-30")).toEqual(["paid", false, 1000, 0]);
    expect(status(400, "2026-12-10")).toEqual(["partlyPaid", false, 400, 600]);
    expect(status(400, "2026-12-30")).toEqual(["partlyPaid", true, 400, 600]);
    expect(status(0, "2026-12-10")).toEqual(["unpaid", false, 0, 1000]);
    expect(status(0, "2026-12-30")).toEqual(["unpaid", true, 0, 1000]);
  });

  it("is not overdue on the due date itself", () => {
    expect(status(0, "2026-12-15")).toEqual(["unpaid", false, 0, 1000]);
  });
});

describe("fees", () => {
  it("has the same totals as the dashboard, equal to what the invoices still owe", async () => {
    const { summary, invoices } = await getFees("s-1001");
    expect(summary).toEqual((await getDashboard("s-1001")).fees);
    expect(invoices.reduce((sum, invoice) => sum + invoice.remaining, 0)).toBe(summary.balance);
  });

  it("lists unpaid invoices first, soonest due first, then paid ones", async () => {
    const { invoices } = await getFees("s-1001");
    expect(invoices.map((invoice) => [invoice.title, invoice.status, invoice.overdue])).toEqual([
      ["Term 2 tuition", "partlyPaid", true],
      ["Examination fee", "partlyPaid", false],
      ["Science lab fee", "unpaid", false],
      ["Term 1 tuition", "paid", false],
      ["Admission fee", "paid", false],
    ]);
  });

  it("lists only this child's payments, newest first", async () => {
    expect((await getFees("s-1001")).payments.map((payment) => payment.id)).toEqual(["p-4", "p-3", "p-2", "p-1"]);
  });

  it("never takes more than an invoice's amount, and pays only the child's own invoices", () => {
    for (const invoice of INVOICES) {
      expect(toInvoiceView(invoice, PAYMENTS, "2026-12-30").remaining).toBeGreaterThanOrEqual(0);
    }
    for (const payment of PAYMENTS) {
      expect(INVOICES.find((invoice) => invoice.id === payment.invoiceId)?.childId).toBe(payment.childId);
    }
  });
});

describe("receipts", () => {
  it("opens for the child it belongs to", async () => {
    expect(await getReceipt("s-1001", "p-3")).toMatchObject({
      receiptNumber: "RCT-2026-0790",
      date: "2026-12-10",
      method: "wallet",
      amount: 700000,
      child: { name: "Aung Myat" },
      invoice: { number: "INV-2026-0874", title: "Term 2 tuition" },
    });
  });

  it.each([
    ["a sibling's receipt", "s-1002", "p-3"],
    ["a blocked child's receipt under a linked child", "s-1001", "p-10"],
    ["a blocked child's own receipt", "s-1003", "p-10"],
    ["an unknown receipt", "s-1001", "p-99"],
    ["a receipt number instead of an ID", "s-1001", "RCT-2026-0790"],
  ])("refuses %s", async (_, childId, receiptId) => {
    await expect(getReceipt(childId, receiptId)).rejects.toMatchObject({ digest: NOT_FOUND });
  });
});

describe("sidebar", () => {
  it("links to this child's own pages, with a label for each", () => {
    const nav = parentsNav("s-1002");
    expect(nav.map((item) => [en.nav[item.key as keyof typeof en.nav], item.href, item.built])).toEqual([
      ["Dashboard", "/parents/s-1002", true],
      ["Attendance", "/parents/s-1002/attendance", true],
      ["Fees", "/parents/s-1002/fees", true],
    ]);
  });
});

describe("pathForChild", () => {
  it("keeps the section but not a page that belongs to the old child", () => {
    expect(pathForChild("/parents/s-1001", "s-1002")).toBe("/parents/s-1002");
    expect(pathForChild("/parents/s-1001/attendance", "s-1002")).toBe("/parents/s-1002/attendance");
    expect(pathForChild("/parents/s-1001/fees/receipts/p-1", "s-1002")).toBe("/parents/s-1002/fees");
  });
});
