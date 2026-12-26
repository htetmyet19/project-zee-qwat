// Text, dates and money for the Parents portal, in the selected language. The
// text is under "parents" in messages/en.json and messages/my.json.
//
// Sync components use useText(); async ones use await getText().

import { useLocale, useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";

type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
type Translate = ReturnType<typeof useTranslations<"parents">>;

export function createText(t: Translate, locale: string) {
  const burmese = locale === "my";

  // Burmese keeps the digits 0-9, to match student IDs, marks and receipts. It
  // also uses full month names: the short ones are single syllables.
  const region = burmese ? "my-u-nu-latn" : "en-GB";
  // Dates are plain calendar days, so format them in UTC to never shift a day.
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
    /**
     * "2026-12-30" → "30 Dec 2026". The only date that is safe in a "use client"
     * file: it uses our own month names, because Chrome has none in Burmese.
     */
    formatDate: (date: string) => {
      const [year, month, day] = date.split("-").map(Number);
      return t("date", { day: `${day}`, month: t(`months.${month as Month}`), year: `${year}` });
    },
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
  return createText(useTranslations("parents"), useLocale());
}

export async function getText() {
  return createText(await getTranslations("parents"), await getLocale());
}
