// Names, dates, times, numbers and errors in the current language.

import { useLocale, useTranslations } from "next-intl";

import { clockParts, weekday } from "@/app/faculty/_lib/dates";
import { localDigits } from "@/app/faculty/_lib/digits";
import { readError } from "@/app/faculty/_lib/errors";
import type { Bilingual } from "@/app/faculty/_lib/types";

export function useFacultyFormat() {
  const locale = useLocale();
  const t = useTranslations("faculty");
  /** Words every portal shares, such as Cancel and Try again. */
  const common = useTranslations("common");

  const number = (value: string | number) => localDigits(value, locale);
  const name = (value: Bilingual) => (locale === "my" ? value.my : value.en);
  /** "Room 101" and "101" are both common in the academic setup; show the number once. */
  const room = (value: string) => t("format.room", { room: number(value.replace(/^room\s+/i, "")) });
  const time = (clock: string) => {
    const { time: value, part } = clockParts(clock);
    return t(`format.${part}`, { time: number(value) });
  };
  const date = (value: string) => {
    const [, month, day] = value.slice(0, 10).split("-");
    return t("format.date", {
      weekday: t(`weekdays.${weekday(value.slice(0, 10))}`),
      day: number(Number(day)),
      month: t(`months.${Number(month)}`),
    });
  };
  const dateTime = (value: string) => t("format.dateTime", { date: date(value), time: time(value.slice(11, 16)) });
  const range = (from: string, to: string) =>
    from === to ? date(from) : t("format.range", { from: date(from), to: date(to) });

  const errorText = (code: string, params: Record<string, string | number> = {}) => {
    const shown = Object.fromEntries(
      Object.entries(params).map(([key, value]) => [key, typeof value === "number" ? number(value) : value]),
    );
    return t.has(`errors.${code}`) ? t(`errors.${code}`, shown) : t("errors.generic");
  };
  const error = (value: unknown) => {
    const { code, params } = readError(value);
    return errorText(code, params);
  };

  return { t, common, locale, number, name, room, time, date, dateTime, range, error, errorText };
}
