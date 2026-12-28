"use client";

// The Attendance tab: a Day / Month switch over the Day sheet (marking one
// day) and the Month view (a month's figures and closing it). The view lives
// in the URL (?view=month; Day is the default and stays out). Leaving the Day
// sheet drops its staged marks, so that switch goes through the page's
// unsaved-changes guard.

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { readStaffPageFilters } from "@/lib/staff-helpers";

import { DayView } from "./DayView";
import { MonthView } from "./MonthView";
import { useUnsavedGuard } from "./unsaved-guard";

export function AttendanceTab() {
  const t = useTranslations("admin.staff.attendance");
  const { filters, setFilters } = useUrlFilters(readStaffPageFilters);
  const { confirmLeave } = useUnsavedGuard();
  const view = filters.view === "month" ? "month" : "day";

  return (
    <div className="flex min-w-0 flex-col gap-(--space-4)">
      <div role="group" aria-label={t("viewLabel")} className="flex gap-(--space-2)">
        <Button
          variant={view === "day" ? "default" : "outline"}
          aria-pressed={view === "day"}
          onClick={() => view !== "day" && setFilters({ view: "" })}
          className="px-(--space-4)"
        >
          {t("day")}
        </Button>
        <Button
          variant={view === "month" ? "default" : "outline"}
          aria-pressed={view === "month"}
          onClick={() => view !== "month" && confirmLeave(() => setFilters({ view: "month" }))}
          className="px-(--space-4)"
        >
          {t("month")}
        </Button>
      </div>

      {view === "day" ? <DayView /> : <MonthView />}
    </div>
  );
}
