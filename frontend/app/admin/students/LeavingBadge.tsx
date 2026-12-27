"use client";

// The neutral badge on an enrolment with a leaving date: "Leaves Mar 31, 2027"
// up to and including that day (`end_date` is the last day at school, so the
// student is still on roll then), and "Left Oct 31, 2026" after it. Used in
// the student list and the student's detail dialog.

import { useFormatter, useTranslations } from "next-intl";

import { ToneBadge } from "@/components/StatusBadge";

/** A `YYYY-MM-DD` date in the UI language, e.g. "Oct 31, 2026". */
export function useDay(): (date: string) => string {
  const format = useFormatter();
  return (date) => format.dateTime(new Date(`${date}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
}

export function LeavingBadge({ endDate }: { endDate: string }) {
  const t = useTranslations("admin.students");
  const day = useDay();
  const today = new Date().toLocaleDateString("en-CA");
  return (
    <ToneBadge tone="neutral">
      {endDate >= today ? t("leavesBadge", { date: day(endDate) }) : t("leftBadge", { date: day(endDate) })}
    </ToneBadge>
  );
}
