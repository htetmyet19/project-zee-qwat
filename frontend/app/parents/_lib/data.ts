// The ONLY file that loads data for the Parents portal. To connect the real
// API, replace the bodies below with requests to Django (forward the cookie as
// lib/server-me.ts does) and keep the function signatures.
//
// Import it only from Server Components, never from a "use client" file: that
// would send every child's sample data to the browser.
//
// Every function that takes a child ID first checks that the child is linked to
// the parent; an unlinked child and an unknown ID both give the same 404. With
// the real API, Django must make this check itself.

import "server-only";

import { notFound } from "next/navigation";

import { summarizeAttendance, summarizeYear } from "./attendance-rules";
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
  SCHOOL_NAME,
  TODAY,
} from "./sample-data";
import type {
  AttendanceMonth,
  Child,
  DashboardData,
  FeesData,
  FeeSummary,
  Invoice,
  InvoiceView,
  Payment,
  Receipt,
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
    attendance: summarizeYear(attendance),
    attendanceThisMonth: summarizeAttendance(attendance.filter((record) => record.date.startsWith(month))),
    attendanceToday: attendance.find((record) => record.date === TODAY)?.status ?? null,
    homework: HOMEWORK.filter((item) => mine(item) && !item.submitted).sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate),
    ),
    exams: EXAMS.filter((exam) => mine(exam) && exam.date >= TODAY).sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    fees: feeSummary(invoicesFor(child.id)),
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
    year: summarizeYear(records),
    records: inMonth,
    previousMonth: months.find((item) => item < selected) ?? null,
    nextMonth: months.findLast((item) => item > selected) ?? null,
  };
}

export async function getFees(childId: string): Promise<FeesData> {
  const child = await getChild(childId);
  const invoices = invoicesFor(child.id);
  const titles = new Map(invoices.map((invoice) => [invoice.id, invoice.title]));

  return {
    summary: feeSummary(invoices),
    invoices: [
      ...invoices.filter((item) => item.remaining > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      ...invoices.filter((item) => item.remaining === 0).sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
    ],
    payments: PAYMENTS.filter((payment) => payment.childId === child.id)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(({ id, receiptNumber, date, method, amount, invoiceId }) => ({
        id,
        receiptNumber,
        date,
        method,
        amount,
        invoiceTitle: titles.get(invoiceId) ?? "",
      })),
  };
}

/** A receipt opens only under the child it belongs to; anything else is the same 404. */
export async function getReceipt(childId: string, receiptId: string): Promise<Receipt> {
  const child = await getChild(childId);
  const payment = PAYMENTS.find((item) => item.id === receiptId && item.childId === child.id);
  const invoice = INVOICES.find((item) => item.id === payment?.invoiceId && item.childId === child.id);
  if (!payment || !invoice) {
    notFound();
  }
  const { receiptNumber, date, method, amount } = payment;
  return {
    schoolName: SCHOOL_NAME,
    receiptNumber,
    date,
    method,
    amount,
    child,
    invoice: { number: invoice.number, title: invoice.title },
  };
}

function invoicesFor(childId: string): InvoiceView[] {
  return INVOICES.filter((invoice) => invoice.childId === childId).map((invoice) =>
    toInvoiceView(invoice, PAYMENTS, TODAY),
  );
}

/** Applies an invoice's own payments. It becomes overdue the day after its due date. */
export function toInvoiceView(invoice: Invoice, payments: Payment[], today: string): InvoiceView {
  const { id, number, title, dueDate, amount } = invoice;
  const paid = payments
    .filter((payment) => payment.invoiceId === id)
    .reduce((sum, payment) => sum + payment.amount, 0);
  const remaining = amount - paid;
  return {
    id,
    number,
    title,
    dueDate,
    amount,
    paid,
    remaining,
    status: remaining <= 0 ? "paid" : paid > 0 ? "partlyPaid" : "unpaid",
    overdue: remaining > 0 && dueDate < today,
  };
}

function feeSummary(invoices: InvoiceView[]): FeeSummary {
  const unpaid = invoices.filter((invoice) => invoice.remaining > 0);
  const total = (items: InvoiceView[]) => items.reduce((sum, item) => sum + item.remaining, 0);
  const upcoming = unpaid.filter((invoice) => !invoice.overdue).map((invoice) => invoice.dueDate);

  return {
    balance: total(unpaid),
    overdue: total(unpaid.filter((invoice) => invoice.overdue)),
    nextDueDate: upcoming.sort()[0] ?? null,
  };
}
