// The rules for a payment a parent submits. The form checks them while the
// parent types, and _lib/payments.ts checks them again on the server. No data
// may be imported here: this file is sent to the browser.

import type { MoneyAccount, PaymentDraft, PaymentError, PaymentErrors, PaymentValues } from "./types";

export const MAX_REFERENCE = 80;
export const MAX_NAME = 120;
export const MAX_NOTE = 250;
/** Older transfers are for the school office. */
export const MAX_DAYS_AGO = 90;

export interface PaymentLimits {
  accounts: MoneyAccount[];
  /** What can still be paid: the remaining amount minus payments already waiting. */
  available: number;
  /** "YYYY-MM-DD" */
  today: string;
}

/** Every wrong field, in the order of the form, or the cleaned values when all are right. */
export function checkPayment(
  draft: PaymentDraft,
  limits: PaymentLimits,
): { errors: PaymentErrors; values: PaymentValues | null } {
  const amount = parseAmount(draft.amount);
  const phone = normalizePhone(draft.payer_phone);
  const values = {
    account: draft.account,
    amount: amount ?? 0,
    date: draft.date.trim(),
    reference: draft.reference.trim(),
    payer_name: draft.payer_name.trim(),
    payer_phone: phone ?? "",
    payer_note: draft.payer_note.trim(),
  };

  const found: Record<keyof PaymentDraft, PaymentError | null> = {
    // Cash is paid at the school office, never through this form.
    account: limits.accounts.some(({ id, kind }) => id === values.account && kind !== "cash")
      ? null
      : { code: "account" },
    amount: checkAmount(draft.amount, amount, limits.available),
    date: checkDate(values.date, limits.today),
    reference: checkText(values.reference, "referenceRequired", MAX_REFERENCE, "referenceLong"),
    payer_name: checkText(values.payer_name, "nameRequired", MAX_NAME, "nameLong"),
    payer_phone: phone ? null : { code: draft.payer_phone.trim() ? "phoneInvalid" : "phoneRequired" },
    payer_note: values.payer_note.length > MAX_NOTE ? { code: "noteLong" } : null,
  };
  const errors = Object.fromEntries(Object.entries(found).filter(([, error]) => error)) as PaymentErrors;
  return { errors, values: Object.keys(errors).length === 0 ? values : null };
}

/** "+95 9 123-456-789" → "09123456789"; null when it isn't a Myanmar mobile number. */
export function normalizePhone(typed: string): string | null {
  // \u2010-\u2015 are the longer dashes that phones and documents insert.
  const digits = latinDigits(typed).replace(/[\s\u2010-\u2015-]/g, "");
  const match = /^(?:\+959|09)(\d{7,9})$/.exec(digits);
  return match ? `09${match[1]}` : null;
}

export function sameReference(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Burmese keyboards type ၀-၉. */
function latinDigits(text: string): string {
  return text.replace(/[\u1040-\u1049]/g, (digit) => String(digit.charCodeAt(0) - 0x1040));
}

function parseAmount(typed: string): number | null {
  const text = latinDigits(typed).trim();
  return /^(\d+|\d{1,3}(,\d{3})+)$/.test(text) ? Number(text.replaceAll(",", "")) : null;
}

function checkAmount(typed: string, amount: number | null, available: number): PaymentError | null {
  if (typed.trim() === "") {
    return { code: "amountRequired" };
  }
  if (!amount) {
    return { code: "amountWhole" };
  }
  return amount > available ? { code: "amountTooMuch", max: available } : null;
}

/** The earliest transfer date a parent can enter. */
export function earliestDate(today: string): string {
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate() - MAX_DAYS_AGO);
  return date.toISOString().slice(0, 10);
}

function checkDate(date: string, today: string): PaymentError | null {
  if (date === "") {
    return { code: "dateRequired" };
  }
  const time = /^2\d{3}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
  // "2026-02-30" would otherwise become 2 March.
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    return { code: "dateInvalid" };
  }
  if (date > today) {
    return { code: "dateFuture" };
  }
  return date < earliestDate(today) ? { code: "dateOld" } : null;
}

function checkText(
  text: string,
  required: PaymentError["code"],
  max: number,
  tooLong: PaymentError["code"],
): PaymentError | null {
  if (text === "") {
    return { code: required };
  }
  return text.length > max ? { code: tooLong } : null;
}
