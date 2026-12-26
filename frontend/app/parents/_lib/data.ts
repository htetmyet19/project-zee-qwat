// The ONLY file that loads data for the Parents portal. To connect the real
// API, replace the bodies below with requests to Django (forward the cookie as
// lib/server-me.ts does) and keep the function signatures.
//
// Import it only from Server Components, never from a "use client" file: that
// would send every child's sample data to the browser.
//
// Every function that takes a child ID first checks that the child is linked to
// the parent; an unlinked child and an unknown ID both give the same 404. With the real API, Django must make this check itself.

import { notFound } from "next/navigation";

import {
  ATTENDANCE,
  CHILDREN,
  EXAMS,
  HOMEWORK,
  INVOICES,
  LESSONS,
  LINKED_CHILD_IDS,
  NOTICES,
  PAYMENTS,
  RESULTS,
  TODAY,
} from "./sample-data";
import type {
  AttendanceMonth,
  AttendanceRecord,
  AttendanceSummary,
  Child,
  DashboardData,
  FeeSummary,
} from "./types";

const DASHBOARD_NOTICES = 3;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The signed-in parent's own children. */
export async function getChildren(): Promise<Child[]> {
  return CHILDREN.filter((child) => LINKED_CHILD_IDS.includes(child.id));
}

/** One linked child; anything else renders the not-found page. */
export async function getChild(childId: string): Promise<Child> {
  const child = (await getChildren()).find((item) => item.id === childId);
  if (!child) {
    notFound();
  }
  return child;
}

export async function getDashboard(childId: string): Promise<DashboardData> {
  const child = await getChild(childId);
  const mine = (item: { childId: string }) => item.childId === child.id;
  const month = TODAY.slice(0, 7);
  const weekday = new Date(TODAY).getUTCDay();
  const attendance = ATTENDANCE.filter(mine);

  return {
    today: TODAY,
    child,
    attendance: summarizeAttendance(attendance.filter((record) => record.date.startsWith(month))),
    attendanceToday: attendance.find((record) => record.date === TODAY)?.status ?? null,
    homework: HOMEWORK.filter((item) => mine(item) && !item.submitted).sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate),
    ),
    exams: EXAMS.filter((exam) => mine(exam) && exam.date >= TODAY).sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    fees: feeSummary(child.id),
    lessons: LESSONS.filter((lesson) => mine(lesson) && lesson.weekday === weekday).sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    ),
    notices: NOTICES.filter(({ childIds }) => childIds === null || childIds.includes(child.id))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, DASHBOARD_NOTICES)
      .map(({ id, title, body, date }) => ({ id, title, body, date })),
    latestResult:
      RESULTS.filter((result) => mine(result) && result.published).sort((a, b) =>
        b.date.localeCompare(a.date),
      )[0] ?? null,
  };
}

/** One month of attendance; a missing or invalid `month` gives the latest one with records. */
export async function getAttendance(childId: string, month?: string): Promise<AttendanceMonth> {
  const child = await getChild(childId);
  const records = ATTENDANCE.filter((record) => record.childId === child.id).sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  // Newest first, like the records.
  const months = [...new Set(records.map((record) => record.date.slice(0, 7)))];
  const selected = month && MONTH.test(month) ? month : (months[0] ?? TODAY.slice(0, 7));
  const inMonth = records.filter((record) => record.date.startsWith(selected));

  return {
    month: selected,
    summary: summarizeAttendance(inMonth),
    records: inMonth,
    previousMonth: months.find((item) => item < selected) ?? null,
    nextMonth: months.findLast((item) => item > selected) ?? null,
  };
}

function summarizeAttendance(records: AttendanceRecord[]): AttendanceSummary {
  const counts = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const { status } of records) {
    counts[status] += 1;
  }
  const attended = counts.present + counts.late;
  return {
    ...counts,
    total: records.length,
    attended,
    rate: records.length === 0 ? null : Math.round((attended / records.length) * 100),
  };
}

function feeSummary(childId: string): FeeSummary {
  const unpaid = INVOICES.filter((invoice) => invoice.childId === childId)
    .map((invoice) => ({ dueDate: invoice.dueDate, balance: invoice.amount - paidOn(invoice.id) }))
    .filter((invoice) => invoice.balance > 0);
  const total = (items: typeof unpaid) => items.reduce((sum, item) => sum + item.balance, 0);
  const upcoming = unpaid.filter((invoice) => invoice.dueDate >= TODAY).map((invoice) => invoice.dueDate);

  return {
    balance: total(unpaid),
    overdue: total(unpaid.filter((invoice) => invoice.dueDate < TODAY)),
    nextDueDate: upcoming.sort()[0] ?? null,
  };
}

function paidOn(invoiceId: string): number {
  return PAYMENTS.filter((payment) => payment.invoiceId === invoiceId).reduce(
    (sum, payment) => sum + payment.amount,
    0,
  );
}
