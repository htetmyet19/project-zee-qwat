// Text, dates and money for the Parents portal, in the selected language. All
// visible text lives in text.en.json and text.my.review.json, which have
// identical keys and can move into messages/en.json and messages/my.json under
// a "parents" key. The Burmese is a draft: rename it once it is approved.
//
// Sync components use useText(); async ones use await getText().

import { createTranslator, useLocale } from "next-intl";
import { getLocale } from "next-intl/server";

import en from "./text.en.json";
import my from "./text.my.review.json";

export function createText(locale: string) {
  const burmese = locale === "my";
  const t = createTranslator({ locale: burmese ? "my" : "en", messages: burmese ? my : en });

  // Burmese keeps the digits 0-9, to match student IDs, marks and receipts. It
  // also uses full month names: the short ones are single syllables.
  const region = burmese ? "my-u-nu-latn" : "en-GB";
  // Dates are plain calendar days, so format them in UTC to never shift a day.
  const shortDate = new Intl.DateTimeFormat(region, {
    day: "numeric",
    month: burmese ? "long" : "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const longDate = new Intl.DateTimeFormat(region, { dateStyle: "full", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(region, { month: "long", year: "numeric", timeZone: "UTC" });
  const day = new Intl.DateTimeFormat(region, {
    weekday: "long",
    day: "numeric",
    month: burmese ? "long" : "short",
    timeZone: "UTC",
  });
  const amounts = new Intl.NumberFormat(region);

  return {
    t,
    /** "2026-12-30" → "30 Dec 2026" */
    formatDate: (date: string) => shortDate.format(new Date(date)),
    /** "2026-12-30" → "Wednesday, 30 December 2026" */
    formatLongDate: (date: string) => longDate.format(new Date(date)),
    /** "2026-12" → "December 2026" */
    formatMonth: (value: string) => month.format(new Date(`${value}-01`)),
    /** "2026-12-30" → "Wednesday 30 Dec" */
    formatDay: (date: string) => day.format(new Date(date)),
    /** 460000 → "460,000 MMK" */
    formatMoney: (amount: number) => t("money", { amount: amounts.format(amount) }),
  };
}

export function useText() {
  return createText(useLocale());
}

export async function getText() {
  return createText(await getLocale());
}

/** English only. Used by [childId]/layout.tsx until that file moves to getText(). */
export const { t } = createText("en");
