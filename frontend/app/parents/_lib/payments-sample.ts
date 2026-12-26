// The sample version of payments, until Finance has an API for parents. Only
// _lib/payments.ts may import it. Submissions live in the server's memory: they
// are kept apart for each signed-in parent and disappear when it restarts.

import { randomUUID } from "node:crypto";

import { sameReference } from "./payment-rules";
import { MONEY_ACCOUNTS, SUBMITTED_PAYMENTS, TODAY } from "./sample-data";
import type { PaymentStatus, SubmittedPayment } from "./types";

export const ACCOUNTS = MONEY_ACCOUNTS;
export { TODAY };

// On globalThis because Next.js may load this file more than once (pages and
// Server Actions, and again after every edit in development).
const memory = globalThis as typeof globalThis & { parentsSubmittedPayments?: Map<number, SubmittedPayment[]> };

function submitted(): Map<number, SubmittedPayment[]> {
  return (memory.parentsSubmittedPayments ??= new Map());
}

/** Newest first. Every parent sees the same sample family, so also the same two examples. */
export function listPayments(parentId: number, childId: string): SubmittedPayment[] {
  return [...(submitted().get(parentId) ?? []), ...SUBMITTED_PAYMENTS].filter(({ student }) => student === childId);
}

export function findByRequestKey(parentId: number, requestKey: string): SubmittedPayment | undefined {
  return submitted()
    .get(parentId)
    ?.find((payment) => payment.request_key === requestKey);
}

/** Waiting or confirmed for the same account, whoever sent it. A rejected or cancelled one is free again. */
export function isReferenceUsed(account: string, reference: string): boolean {
  return [...SUBMITTED_PAYMENTS, ...[...submitted().values()].flat()].some(
    (payment) =>
      payment.account === account &&
      (payment.status === "pending" || payment.status === "posted") &&
      sameReference(payment.reference, reference),
  );
}

export function savePayment(
  parentId: number,
  payment: Omit<SubmittedPayment, "id" | "status" | "note" | "receipt">,
): SubmittedPayment {
  const saved: SubmittedPayment = { ...payment, id: randomUUID(), status: "pending", note: "", receipt: null };
  submitted().set(parentId, [saved, ...(submitted().get(parentId) ?? [])]);
  return saved;
}

// --- For unit tests only. No page or action may call these: only Finance decides. ---

export function clearSubmitted() {
  submitted().clear();
}

export function setStatusForTest(id: string, status: PaymentStatus) {
  for (const payment of [...submitted().values()].flat()) {
    if (payment.id === id) {
      payment.status = status;
    }
  }
}
