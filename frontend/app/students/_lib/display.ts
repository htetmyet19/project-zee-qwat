// Dates and numbers in the reader's language. Day and month names come from
// our messages, not Intl: Chrome on Windows has no Burmese date data and would
// silently show English, which also breaks server/browser rendering.

import { todayInYangon, weekdayOf } from "./dates";
import type { IsoDate, Localized } from "./types";

/** `t` for the `students` namespace. */
type Translate = (key: string, values?: Record<string, string>) => string;

const MYANMAR_DIGITS = "၀၁၂၃၄၅၆၇၈၉";

export function createDisplay(t: Translate, locale: string) {
  const digits = (text: string | number) =>
    locale === "my" ? String(text).replace(/[0-9]/g, (digit) => MYANMAR_DIGITS[Number(digit)]) : String(text);
  const weekday = (day: number) => t(`calendar.weekdays.${day}`);
  const monthName = (value: string) => t(`calendar.months.${Number(value.slice(5, 7))}`);
  const date = (value: IsoDate) =>
    t("calendar.date", {
      weekday: weekday(weekdayOf(value)),
      day: digits(Number(value.slice(8, 10))),
      month: monthName(value),
      year: digits(value.slice(0, 4)),
    });

  return {
    /** Text the school wrote in both languages. */
    text: (value: Localized) => (locale === "my" ? value.my : value.en),
    digits,
    weekday,
    date,
    /** A server timestamp, shown in Myanmar time. */
    moment: (value: string) => {
      const at = new Date(value);
      const time = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Yangon",
        hour: "2-digit",
        minute: "2-digit",
      }).format(at);
      return `${date(todayInYangon(at))} · ${digits(time)}`;
    },
    percent: (value: number) => `${digits(value)}%`,
    money: (amount: number) =>
      t("money", { amount: digits(new Intl.NumberFormat("en").format(amount)) }),
  };
}
