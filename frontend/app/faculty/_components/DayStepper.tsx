"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { addDays } from "@/app/faculty/_lib/dates";

/** Moves by day or week with the date in words, because browsers write dates in different orders. */
export function DayStepper({
  label,
  date,
  today,
  step = 1,
  min,
  max,
  onChange,
}: {
  label: string;
  date: string;
  today: string;
  step?: 1 | 7;
  min?: string;
  max?: string;
  onChange: (date: string) => void;
}) {
  const { t } = useFacultyFormat();
  const [before, after] = [addDays(date, -step), addDays(date, step)];
  return (
    <div className="flex flex-wrap items-center gap-(--space-2)">
      <Button
        variant="outline"
        size="icon"
        aria-label={t(step === 7 ? "timetable.previousWeek" : "timetable.previousDay")}
        disabled={min !== undefined && before < min}
        onClick={() => onChange(before)}
        className="size-11"
      >
        <ChevronLeft aria-hidden className="size-5" />
      </Button>
      <p aria-live="polite" className="min-w-0 flex-1 text-center text-base font-semibold sm:min-w-56 sm:flex-none">
        {label}
      </p>
      <Button
        variant="outline"
        size="icon"
        aria-label={t(step === 7 ? "timetable.nextWeek" : "timetable.nextDay")}
        disabled={max !== undefined && after > max}
        onClick={() => onChange(after)}
        className="size-11"
      >
        <ChevronRight aria-hidden className="size-5" />
      </Button>
      {date !== today && (
        <Button variant="outline" onClick={() => onChange(today)} className="h-11 px-(--space-4)">
          {t("timetable.today")}
        </Button>
      )}
    </div>
  );
}
