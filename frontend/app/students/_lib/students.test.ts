import { existsSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import sharedMy from "@/messages/my.json";

import en from "../_messages/en.json";
import my from "../_messages/my.json";
import { addDays, todayInYangon, weekdayOf } from "./dates";
import { createDisplay } from "./display";
import { withStudentMessages } from "./i18n";
import * as mocks from "./mocks";
import { STUDENT_NAV } from "./nav";
import { blankForm, rejectedFields, requestSchema, toPayload } from "./requests";
import { outcomeOf, summarizeAttendance, summarizeMarks } from "./school-rules";
import { feeTotals, invoiceStatus, upcomingExams } from "./summaries";
import type { AttendanceStatus } from "./types";

afterEach(() => vi.useRealTimers());

function flat(value: object, prefix = ""): [string, string][] {
  return Object.entries(value).flatMap(([key, child]): [string, string][] =>
    typeof child === "string" ? [[prefix + key, child]] : flat(child, `${prefix}${key}.`),
  );
}

describe("dates", () => {
  it("uses Myanmar's date, not UTC's", () => {
    expect(todayInYangon(new Date("2026-12-29T18:00:00Z"))).toBe("2026-12-30");
  });
  it("crosses months and names weekdays", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOf("2026-12-27")).toBe(7);
    expect(weekdayOf("2026-12-30")).toBe(3);
  });
});

describe("messages", () => {
  it("has a Burmese text for every student text", () => {
    expect(flat(my).map(([key]) => key).sort()).toEqual(flat(en).map(([key]) => key).sort());
  });
  it("keeps the same placeholders in both languages", () => {
    const placeholders = (messages: object) =>
      Object.fromEntries(
        flat(messages).map(([key, text]) => [key, [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map(([, name]) => name))].sort()]),
      );
    expect(placeholders(my)).toEqual(placeholders(en));
  });
  it("uses Myanmar Unicode, never Zawgyi", () => {
    for (const [key, text] of flat(my)) {
      expect(text, key).not.toMatch(/[\u1050-\u109F]|(^|[^\u1000-\u109F])\u1031/);
    }
  });
  it("adds to the shared texts without losing any", () => {
    const merged = withStudentMessages(sharedMy, "my");
    expect(merged.logout).toEqual(sharedMy.logout);
    expect(merged.nav).toMatchObject({ ...sharedMy.nav, ...my.nav });
  });
});

describe("display", () => {
  const displayIn = (locale: "en" | "my") =>
    createDisplay(
      createTranslator({ locale, messages: locale === "my" ? my : en, namespace: "students" }) as never,
      locale,
    );
  it("writes dates and money in English", () => {
    const show = displayIn("en");
    expect(show.date("2026-12-30")).toBe("Wednesday, 30 December 2026");
    expect(show.money(150000)).toBe("150,000 Ks");
    expect(show.moment("2026-12-29T18:00:00Z")).toBe("Wednesday, 30 December 2026 · 00:30");
  });
  it("writes dates and money in Burmese without relying on the browser", () => {
    const show = displayIn("my");
    expect(show.date("2026-12-30")).toBe("၂၀၂၆ ဒီဇင်ဘာ ၃၀၊ ဗုဒ္ဓဟူး");
    expect(show.money(150000)).toBe("၁၅၀,၀၀၀ ကျပ်");
    expect(show.percent(93)).toBe("၉၃%");
    expect(show.text({ en: "Hall 1", my: "ခန်းမ ၁" })).toBe("ခန်းမ ၁");
  });
});

describe("navigation", () => {
  it.each(STUDENT_NAV)("$href has a page and a name in both languages", ({ href, key }) => {
    expect(existsSync(path.resolve(import.meta.dirname, "../../..", "app", `.${href}`, "page.tsx"))).toBe(true);
    expect({ ...sharedMy.nav, ...my.nav }).toHaveProperty(key);
  });
});

describe("Myanmar high school rules", () => {
  it.each([
    ["myanmar", 39, "below"],
    ["myanmar", 40, "pass"],
    ["myanmar", 74, "pass"],
    ["myanmar", 75, "distinction"],
    ["biology", 75, "distinction"],
    ["mathematics", 79, "pass"],
    ["mathematics", 80, "distinction"],
    ["physics", 79, "pass"],
    ["chemistry", 80, "distinction"],
  ] as const)("%s with %i is %s", (subject, mark, outcome) => {
    expect(outcomeOf({ subject, mark })).toBe(outcome);
  });
  it("counts one failed subject even when the total is high", () => {
    expect(
      summarizeMarks([
        { subject: "english", mark: 95 },
        { subject: "physics", mark: 39 },
      ]),
    ).toEqual({ total: 134, fullTotal: 200, below: 1, distinctions: 1 });
  });

  const days = (counts: Partial<Record<AttendanceStatus, number>>) =>
    Object.entries(counts).flatMap(([status, count]) =>
      Array.from({ length: count }, () => ({ date: "2026-12-01", status: status as AttendanceStatus })),
    );
  it("counts late as at school but not leave", () => {
    expect(summarizeAttendance(days({ present: 7, late: 1, absent: 1, excused: 1 }))).toMatchObject({ attended: 8, percent: 80 });
  });
  it("warns only below 75%, and never rounds up to it", () => {
    expect(summarizeAttendance(days({ present: 15, absent: 5 }))).toMatchObject({ percent: 75, belowMinimum: false });
    expect(summarizeAttendance(days({ present: 47, absent: 16 }))).toMatchObject({ percent: 74, belowMinimum: true });
    expect(summarizeAttendance([])).toMatchObject({ percent: null, belowMinimum: false });
  });
});

describe("fees and exams", () => {
  it("is overdue only after the due date, and never when paid", () => {
    const invoice = { id: 1, number: "", title: { en: "", my: "" }, due_date: "2026-12-30", amount: 10, paid: 4 };
    expect(invoiceStatus(invoice, "2026-12-30")).toBe("unpaid");
    expect(invoiceStatus(invoice, "2026-12-31")).toBe("overdue");
    expect(invoiceStatus({ ...invoice, paid: 10 }, "2026-12-31")).toBe("paid");
    expect(feeTotals([invoice, { ...invoice, due_date: "2027-01-05" }], "2026-12-31")).toEqual({ balance: 12, overdue: 6 });
  });
  it("lists only exams with papers still to sit", () => {
    expect(upcomingExams(mocks.exams(), "2027-01-12")[0].papers.map(({ subject }) => subject)).toEqual(["physics", "chemistry"]);
    expect(upcomingExams(mocks.exams(), "2027-01-14")).toEqual([]);
  });
});

describe("sample data", () => {
  it("agrees with the Parents module's sample student on 30 December", () => {
    vi.useFakeTimers({ now: new Date("2026-12-30T06:00:00Z") });
    expect(feeTotals(mocks.invoices(), "2026-12-30")).toEqual({ balance: 610_000, overdue: 500_000 });
    expect(summarizeAttendance(mocks.attendance()).counts).toMatchObject({ late: 2, absent: 1, excused: 2 });
  });
  it("has attendance only for past school days", () => {
    vi.useFakeTimers({ now: new Date("2027-01-06T06:00:00Z") });
    const closed = mocks.timetable().holidays.map(({ date }) => date);
    expect(mocks.attendance().every(({ date }) => weekdayOf(date) <= 5 && date < "2027-01-06" && !closed.includes(date))).toBe(true);
  });
  it("has eight periods on every school day", () => {
    for (const day of [1, 2, 3, 4, 5]) {
      expect(mocks.timetable().lessons.filter(({ weekday, subject }) => weekday === day && subject)).toHaveLength(8);
    }
  });
  it("never includes marks for an unpublished result", () => {
    const hidden = mocks.results().filter((result) => !result.published);
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).not.toHaveProperty("marks");
  });
});

describe("request form", () => {
  const leave = {
    type: "leave",
    start_date: "2027-01-11",
    end_date: "2027-01-12",
    leave_reason: "sick",
    guardian_informed: true,
    reason: "",
  } as const;
  const errorsOf = (form: unknown) =>
    requestSchema.safeParse(form).error?.issues.map((issue) => `${String(issue.path[0])}:${issue.message}`) ?? [];

  it("needs no typing for ordinary leave", () => {
    expect(errorsOf(leave)).toEqual([]);
    expect(errorsOf({ ...leave, leave_reason: "other" })).toEqual(["reason:reasonRequired"]);
  });
  it("needs a reason and an informed guardian", () => {
    expect(errorsOf(blankForm("leave", "2027-01-11"))).toEqual([
      "leave_reason:leaveReasonRequired",
      "guardian_informed:guardianRequired",
    ]);
    // What an untouched radio group really gives.
    expect(errorsOf({ ...leave, leave_reason: null })).toEqual(["leave_reason:leaveReasonRequired"]);
  });
  it("checks dates only for types that use them", () => {
    expect(errorsOf({ ...leave, end_date: "2027-01-10" })).toEqual(["end_date:dateOrder"]);
    expect(errorsOf(blankForm("attendance_correction", "2027-01-11"))).toEqual(["start_date:dateRequired", "reason:reasonRequired"]);
    expect(errorsOf({ ...blankForm("result_query", "2027-01-11"), reason: "Physics mark" })).toEqual([]);
    expect(errorsOf({ ...leave, reason: "a".repeat(1001) })).toEqual(["reason:reasonLong"]);
  });
  it("sends only the answers that belong to the type", () => {
    expect(toPayload(leave)).toEqual(leave);
    expect(toPayload({ ...leave, type: "attendance_correction", reason: "x" })).toEqual({
      type: "attendance_correction",
      start_date: "2027-01-11",
      reason: "x",
    });
    expect(toPayload({ ...leave, type: "details_correction", reason: "x" })).toEqual({ type: "details_correction", reason: "x" });
  });
  it("finds the fields the server rejected", () => {
    expect(rejectedFields(new ApiError(400, { end_date: ["no"], guardian_informed: ["no"] }))).toEqual(["end_date", "guardian_informed"]);
    expect(rejectedFields(new ApiError(400, { detail: "no" }))).toEqual([]);
    expect(rejectedFields(new Error("offline"))).toEqual([]);
  });
});
