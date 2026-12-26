import type { Exam, Invoice, IsoDate } from "./types";

export function balanceOf(invoice: Invoice): number {
  return invoice.amount - invoice.paid;
}

export function invoiceStatus(invoice: Invoice, today: IsoDate): "paid" | "overdue" | "unpaid" {
  if (balanceOf(invoice) <= 0) {
    return "paid";
  }
  return invoice.due_date < today ? "overdue" : "unpaid";
}

/** What is still to pay in total, and how much of it is past its due date. */
export function feeTotals(invoices: Invoice[], today: IsoDate) {
  const sum = (list: Invoice[]) => list.reduce((total, invoice) => total + balanceOf(invoice), 0);
  return {
    balance: sum(invoices),
    overdue: sum(invoices.filter((invoice) => invoiceStatus(invoice, today) === "overdue")),
  };
}

/** Exams that still have a paper to sit, each with only its remaining papers, soonest first. */
export function upcomingExams(exams: Exam[], today: IsoDate): Exam[] {
  return exams
    .map((exam) => ({
      ...exam,
      papers: exam.papers
        .filter((paper) => paper.date >= today)
        .sort((a, b) => `${a.date}${a.starts_at}`.localeCompare(`${b.date}${b.starts_at}`)),
    }))
    .filter((exam) => exam.papers.length > 0)
    .sort((a, b) => a.papers[0].date.localeCompare(b.papers[0].date));
}
