// The ONLY file the pages use to load and save parents' payments. It runs on
// the server only: never import it from a "use client" file.
//
// To connect Finance, replace what comes from ./payments-sample with requests
// to its API and keep the functions below. Finance must then make every check
// here itself; see docs/parents/finance-api.md, a proposal for Finance PR 2.

import "server-only";

import { notFound } from "next/navigation";

import type { Me } from "@/types/api";

import { getFees } from "./data";
import { checkPayment } from "./payment-rules";
import {
  ACCOUNTS,
  findByRequestKey,
  isReferenceUsed,
  listPayments,
  samplePaymentsAllowed,
  savePayment,
  TODAY,
} from "./payments-sample";
import { getSignedInParent } from "./signed-in-parent";
import type {
  InvoiceToPay,
  InvoiceView,
  MoneyAccount,
  PaymentDraft,
  PaymentValues,
  SubmitResult,
  SubmittedPayment,
} from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether parents can submit payments. When not, the pages show nothing about it. */
export function paymentsAreOpen(): boolean {
  return samplePaymentsAllowed();
}

/** The school's active accounts. */
export async function getAccounts(): Promise<MoneyAccount[]> {
  return ACCOUNTS;
}

/** What this parent submitted for one child, newest first. */
export async function getPayments(childId: string): Promise<SubmittedPayment[]> {
  const parent = await getSignedInParent();
  await getFees(childId); // Not found unless the child is linked.
  return paymentsAreOpen() ? listPayments(parent, childId) : [];
}

/** One invoice of a linked child, with what can still be paid. Anything else is not found. */
export async function getInvoiceToPay(childId: string, invoiceId: string): Promise<InvoiceToPay> {
  return findInvoiceToPay(await getSignedInParent(), childId, invoiceId);
}

async function findInvoiceToPay(parent: Me, childId: string, invoiceId: string): Promise<InvoiceToPay> {
  const { invoices } = await getFees(childId);
  const invoice = invoices.find((item) => item.id === invoiceId);
  if (!invoice || !paymentsAreOpen()) {
    notFound();
  }
  const payments = listPayments(parent, childId);
  return {
    invoice,
    waiting: waitingFor(invoice.id, payments),
    available: availableFor(invoice, payments),
    today: TODAY,
  };
}

/** The part of an invoice that Finance still has to check. */
export function waitingFor(invoiceId: string, payments: SubmittedPayment[]): number {
  return payments
    .filter((payment) => payment.status === "pending")
    .flatMap((payment) => payment.requested)
    .filter((part) => part.invoice === invoiceId)
    .reduce((sum, part) => sum + part.amount, 0);
}

/** What can still be paid: the remaining amount minus payments already waiting. */
export function availableFor(invoice: InvoiceView, payments: SubmittedPayment[]): number {
  return Math.max(0, invoice.remaining - waitingFor(invoice.id, payments));
}

/**
 * Saves a payment for Finance to check. Everything in `draft` comes from the
 * browser, so nothing in it is trusted.
 */
export async function submitPayment(
  childId: string,
  invoiceId: string,
  requestKey: string,
  draft: PaymentDraft,
): Promise<SubmitResult> {
  const parent = await getSignedInParent();
  if (!paymentsAreOpen()) {
    return { ok: false, errors: {}, form: "failed" };
  }
  const accounts = await getAccounts();
  const { invoice, today } = await findInvoiceToPay(parent, childId, invoiceId);
  // No "await" from here to savePayment, so nothing else can run in between and
  // two payments sent at the same moment can't both fit in the same amount.
  const available = availableFor(invoice, listPayments(parent, childId));

  if (typeof requestKey !== "string" || !UUID.test(requestKey)) {
    return { ok: false, errors: {}, form: "failed" };
  }
  const typed = onlyText(draft);

  // A double click or a repeated request gets the payment it already made.
  const before = findByRequestKey(parent, requestKey);
  if (before) {
    const { values } = checkPayment(typed, { accounts, today, available: Infinity });
    return values && before.student === childId && isSame(before, invoiceId, values)
      ? { ok: true, id: before.id }
      : { ok: false, errors: {}, form: "formUsed" };
  }

  if (available === 0) {
    return { ok: false, errors: {}, form: "nothingLeft" };
  }
  const { errors, values } = checkPayment(typed, { accounts, today, available });
  if (!values) {
    return { ok: false, errors };
  }
  if (isReferenceUsed(parent, values.account, values.reference)) {
    return { ok: false, errors: { reference: { code: "referenceUsed" } } };
  }
  const { id } = savePayment(parent, {
    ...values,
    student: childId,
    request_key: requestKey,
    requested: [{ invoice: invoiceId, amount: values.amount }],
  });
  return { ok: true, id };
}

function onlyText(draft: unknown): PaymentDraft {
  const given = (typeof draft === "object" && draft !== null ? draft : {}) as Record<string, unknown>;
  const text = (name: keyof PaymentDraft) => (typeof given[name] === "string" ? given[name] : "");
  return {
    account: text("account"),
    amount: text("amount"),
    date: text("date"),
    reference: text("reference"),
    payer_name: text("payer_name"),
    payer_phone: text("payer_phone"),
    payer_note: text("payer_note"),
  };
}

function isSame(payment: SubmittedPayment, invoiceId: string, values: PaymentValues): boolean {
  const names = Object.keys(values) as (keyof PaymentValues)[];
  return payment.requested[0].invoice === invoiceId && names.every((name) => payment[name] === values[name]);
}
