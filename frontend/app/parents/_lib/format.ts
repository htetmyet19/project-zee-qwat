// Text and number formatting for the Parents portal. All visible text lives in
// text.en.json; it has the same shape as messages/en.json, so it can move there
// later under a "parents" key.

import { createTranslator } from "next-intl";

import messages from "./text.en.json";

export const t = createTranslator({ locale: "en", messages });

// Dates are plain calendar days, so format them in UTC to never shift a day.
const SHORT_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const LONG_DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" });
const AMOUNT = new Intl.NumberFormat("en-GB");

/** "2026-12-30" → "30 Dec 2026" */
export function formatDate(date: string): string {
  return SHORT_DATE.format(new Date(date));
}

/** "2026-12-30" → "Wednesday 30 December 2026" */
export function formatLongDate(date: string): string {
  return LONG_DATE.format(new Date(date));
}

/** 460000 → "460,000 MMK" */
export function formatMoney(amount: number): string {
  return t("money", { amount: AMOUNT.format(amount) });
}
