// The sample version of payments, until Finance has an API for parents. Only
// _lib/payments.ts may import it. Submissions live in the server's memory: they
// are kept apart for each signed-in parent and disappear when it restarts.
// Nothing reaches Finance, so a production build refuses it (samplePaymentsAllowed).

import "server-only";

import { randomUUID } from "node:crypto";

import type { Me } from "@/types/api";

import { sameReference } from "./payment-rules";
import { MONEY_ACCOUNTS, SUBMITTED_PAYMENTS, TODAY } from "./sample-data";
import type { PaymentStatus, SubmittedPayment } from "./types";

export const ACCOUNTS = MONEY_ACCOUNTS;
export { TODAY };

// On globalThis because Next.js may load this file more than once (pages and
// Server Actions, and again after every edit in development).
const memory = globalThis as typeof globalThis & { parentsSubmittedPayments?: Submission[] };

interface Submission {
  parent: number;
  school: number | undefined;
  payment: SubmittedPayment;
}

/** Newest first. */
function submitted(): Submission[] {
  return (memory.parentsSubmittedPayments ??= []);
}

/**
 * Sample payments must never look real, so a production build has them only when
 * it was made for the demo. Next.js fixes both values during the build.
 */
export function samplePaymentsAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_PARENTS_SAMPLE_DATA === "1";
}

function paymentsOf(parent: Me): SubmittedPayment[] {
  return submitted()
    .filter((item) => item.parent === parent.id)
    .map(({ payment }) => payment);
}

/** Newest first. Every parent sees the same sample family, so also the same two examples. */
export function listPayments(parent: Me, childId: string): SubmittedPayment[] {
  return [...paymentsOf(parent), ...SUBMITTED_PAYMENTS].filter(({ student }) => student === childId);
}

export function findByRequestKey(parent: Me, requestKey: string): SubmittedPayment | undefined {
  return paymentsOf(parent).find((payment) => payment.request_key === requestKey);
}

/**
 * Waiting or confirmed for the same account of the parent's school, whoever
 * sent it. A rejected or cancelled one is free again.
 */
export function isReferenceUsed(parent: Me, account: string, reference: string): boolean {
  const inSchool = submitted()
    .filter((item) => item.school === parent.school?.id)
    .map(({ payment }) => payment);
  return [...SUBMITTED_PAYMENTS, ...inSchool].some(
    (payment) =>
      payment.account === account &&
      (payment.status === "pending" || payment.status === "posted") &&
      sameReference(payment.reference, reference),
  );
}

export function savePayment(
  parent: Me,
  payment: Omit<SubmittedPayment, "id" | "status" | "note" | "receipt">,
): SubmittedPayment {
  const saved: SubmittedPayment = { ...payment, id: randomUUID(), status: "pending", note: "", receipt: null };
  submitted().unshift({ parent: parent.id, school: parent.school?.id, payment: saved });
  return saved;
}

// --- For unit tests only. No page or action may call these: only Finance decides. ---

export function clearSubmitted() {
  submitted().length = 0;
}

export function setStatusForTest(id: string, status: PaymentStatus) {
  for (const { payment } of submitted()) {
    if (payment.id === id) {
      payment.status = status;
    }
  }
}
