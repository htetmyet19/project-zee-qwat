"use client";

// The Attendance tab's Day sheet: one row per person on staff that day (plus
// anyone already marked), four mark buttons each, an optional note, counts per
// status, "Mark the rest present" and "Save changes". Changes are staged here
// and sent as one all-or-nothing PUT of the rows that changed; the page's
// unsaved-changes guard asks before anything drops them (the date, the Day /
// Month switch, the tab, a link). The date lives in the URL (?date=), today
// (Asia/Yangon) when absent, broken or in the future. A closed month's sheet is
// read-only.

import { ShieldAlert, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { EmptyState } from "@/components/EmptyState";
import { FormInput } from "@/components/FormInput";
import { Loading } from "@/components/Loading";
import { type StatusTone, ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api";
import { asLocale, formatDay, yangonToday } from "@/lib/finance-oversight";
import { noteSchema } from "@/lib/staff-forms";
import {
  dayCounts,
  displayName,
  displayPosition,
  effective,
  MARK_STATUSES,
  MARK_TONES,
  markRestPresent,
  readStaffPageFilters,
  rowErrorKey,
  type Staged,
  stagedEntries,
  staffMessageText,
  toggleStatus,
} from "@/lib/staff-helpers";
import { cn } from "@/lib/utils";
import { useSaveStaffDay, useStaffDay } from "@/services/staff";
import type { DayRow, MarkStatus } from "@/types/staff";

import { useUnsavedGuard } from "./unsaved-guard";

/** A chosen mark button, in its status colour. */
const CHOSEN_CLASSES: Record<StatusTone, string> = {
  success: "border-(--success) bg-(--success-bg) text-(--success) hover:bg-(--success-bg) hover:text-(--success)",
  warning: "border-(--warning) bg-(--warning-bg) text-(--warning) hover:bg-(--warning-bg) hover:text-(--warning)",
  error: "border-(--error) bg-(--error-bg) text-(--error) hover:bg-(--error-bg) hover:text-(--error)",
  info: "border-(--info) bg-(--info-bg) text-(--info) hover:bg-(--info-bg) hover:text-(--info)",
  neutral: "border-(--neutral) bg-(--neutral-bg) text-(--neutral) hover:bg-(--neutral-bg) hover:text-(--neutral)",
};

/** Whether `day` is a real calendar date (`2026-02-31` isn't). */
function isRealDate(day: string): boolean {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** The parsed JSON object of an `ApiError`, or null. */
function errorBody(err: unknown): Record<string, unknown> | null {
  if (!(err instanceof ApiError) || typeof err.data !== "object" || err.data === null) return null;
  return err.data as Record<string, unknown>;
}

export function DayView() {
  const t = useTranslations("admin.staff");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { filters, setFilters } = useUrlFilters(readStaffPageFilters);
  const { setDirty, confirmLeave } = useUnsavedGuard();

  const today = yangonToday();
  // Text order is date order for YYYY-MM-DD.
  const day = filters.date && filters.date <= today && isRealDate(filters.date) ? filters.date : today;

  const query = useStaffDay(day);
  const save = useSaveStaffDay();
  const savingRef = useRef(false);

  const [staged, setStaged] = useState<Staged>({});
  const [openNotes, setOpenNotes] = useState<Record<number, boolean>>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Another day: drop this day's staged marks and messages (React's "adjust state when a prop changes").
  const [shownDay, setShownDay] = useState(day);
  if (shownDay !== day) {
    setShownDay(day);
    setStaged({});
    setOpenNotes({});
    setRowErrors({});
    setError(null);
    setSaved(false);
  }

  const rows = query.data?.rows ?? [];
  const entries = stagedEntries(rows, staged);
  const dirty = entries.length > 0;

  useEffect(() => {
    setDirty(dirty);
  }, [dirty, setDirty]);

  // Once the sheet goes away (Month, the Staff tab), nothing it staged can stay "unsaved".
  useEffect(() => () => setDirty(false), [setDirty]);

  function stage(row: DayRow, change: { status: MarkStatus | null; note: string }) {
    setStaged((prev) => ({ ...prev, [row.staff.id]: change }));
    setSaved(false);
  }

  function tap(row: DayRow, tapped: MarkStatus) {
    const current = effective(row, staged);
    const status = toggleStatus(current.status, tapped);
    // The API refuses a note without a status, so clearing the mark clears its note.
    stage(row, { status, note: status === null ? "" : current.note });
  }

  function changeDate(value: string) {
    confirmLeave(() => setFilters({ date: value === today ? "" : value }));
  }

  function submit() {
    if (savingRef.current || !dirty) return;
    savingRef.current = true;
    setError(null);
    setRowErrors({});
    setSaved(false);
    save.mutate(
      { date: day, entries },
      {
        onSuccess: () => {
          setStaged({});
          setOpenNotes({});
          setSaved(true);
        },
        onError: (err) => {
          const body = errorBody(err);
          const detail = typeof body?.detail === "string" ? body.detail : null;
          setError(detail ? staffMessageText(detail, t, locale) : t("genericError"));
          const refused = body?.rows;
          if (typeof refused === "object" && refused !== null) {
            const next: Record<number, string> = {};
            for (const [id, message] of Object.entries(refused as Record<string, unknown>)) {
              if (typeof message !== "string") continue;
              const key = rowErrorKey(message);
              next[Number(id)] = key ? t(`rowErrors.${key}`) : message;
            }
            setRowErrors(next);
          }
        },
        onSettled: () => {
          savingRef.current = false;
        },
      },
    );
  }

  const dateField = (
    <FormInput
      type="date"
      label={t("day.date")}
      value={day}
      max={today}
      disabled={save.isPending}
      onChange={(event) => changeDate(event.target.value)}
      containerClassName="sm:w-44"
    />
  );

  if (query.data === undefined) {
    let body = <Loading />;
    if (query.error instanceof ApiError && query.error.status === 403) {
      body = (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState icon={ShieldAlert} title={t("forbidden.title")} description={t("forbidden.description")} role="alert" />
        </section>
      );
    } else if (query.error) {
      body = (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            title={t("loadError.title")}
            description={t("loadError.description")}
            role="alert"
            action={
              <Button variant="outline" onClick={() => query.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            }
          />
        </section>
      );
    }
    return (
      <div className="flex min-w-0 flex-col gap-(--space-4)">
        {dateField}
        {body}
      </div>
    );
  }

  const closed = query.data.month_closed;
  const counts = dayCounts(rows, staged);
  const tooLong = rows.some((row) => !noteSchema.safeParse(effective(row, staged).note).success);
  const dayLabel = formatDay(day, asLocale(locale));

  if (rows.length === 0) {
    return (
      <div className="flex min-w-0 flex-col gap-(--space-4)">
        {dateField}
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={Users}
            title={t("day.empty.title")}
            description={t("day.empty.description")}
            action={
              <Button
                variant="outline"
                onClick={() => setFilters({ tab: "", view: "", date: "", year: "", month: "" })}
                className="px-(--space-4)"
              >
                {t("day.goToStaff")}
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-(--space-4)">
      {dateField}

      {closed && (
        <p role="status" className="rounded-(--button-radius) bg-(--info-bg) px-(--space-3) py-(--space-2) text-(--info)">
          {t("day.closedBanner")}
        </p>
      )}

      <div className="flex flex-col gap-(--space-3) rounded-(--card-radius) border bg-card p-(--card-padding)">
        <ul className="flex flex-wrap gap-x-(--space-4) gap-y-(--space-1)">
          {MARK_STATUSES.map((status) => (
            <li key={status}>{t("day.count", { label: t(`mark.${status}`), count: counts[status] })}</li>
          ))}
          <li>{t("day.count", { label: t("day.notMarked"), count: counts.notMarked })}</li>
        </ul>
        {!closed && (
          <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-center sm:justify-between">
            <p role="status" className="min-w-0 text-muted-foreground wrap-break-word">
              {dirty ? t("day.unsaved", { count: entries.length }) : saved ? t("day.saved", { date: dayLabel }) : null}
            </p>
            <div className="flex flex-col gap-(--space-2) sm:flex-row">
              <Button
                variant="outline"
                onClick={() => setStaged((prev) => markRestPresent(rows, prev))}
                disabled={counts.notMarked === 0 || save.isPending}
                className="px-(--space-4)"
              >
                {t("day.markRest")}
              </Button>
              <Button onClick={submit} disabled={!dirty || tooLong || save.isPending} className="px-(--space-4)">
                {save.isPending ? t("day.saving") : t("day.save")}
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
            {error}
          </p>
        )}
      </div>

      <ul aria-label={t("day.caption", { date: dayLabel })} className="flex flex-col divide-y rounded-(--card-radius) border bg-card">
        {rows.map((row) => (
          <DayRowItem
            key={row.staff.id}
            row={row}
            mark={effective(row, staged)}
            readOnly={closed}
            busy={save.isPending}
            noteOpen={Boolean(openNotes[row.staff.id])}
            error={rowErrors[row.staff.id]}
            onTap={(status) => tap(row, status)}
            onOpenNote={() => setOpenNotes((prev) => ({ ...prev, [row.staff.id]: true }))}
            onNote={(note) => stage(row, { status: effective(row, staged).status, note })}
          />
        ))}
      </ul>
    </div>
  );
}

function DayRowItem({
  row,
  mark,
  readOnly,
  busy,
  noteOpen,
  error,
  onTap,
  onOpenNote,
  onNote,
}: {
  row: DayRow;
  mark: { status: MarkStatus | null; note: string };
  readOnly: boolean;
  busy: boolean;
  noteOpen: boolean;
  error: string | undefined;
  onTap: (status: MarkStatus) => void;
  onOpenNote: () => void;
  onNote: (note: string) => void;
}) {
  const t = useTranslations("admin.staff");
  const locale = useLocale();
  const name = displayName(row.staff, locale);
  const noteCheck = noteSchema.safeParse(mark.note);
  const noteError = noteCheck.success ? undefined : staffMessageText(noteCheck.error.issues[0].message, t, locale);
  const editing = noteOpen && !readOnly;

  return (
    <li className="flex min-w-0 flex-col gap-(--space-3) px-(--space-4) py-(--space-3) md:flex-row md:items-start md:justify-between">
      <div className="flex min-w-0 flex-col gap-(--space-1)">
        <div className="flex flex-wrap items-center gap-(--space-2)">
          <span className="font-medium wrap-break-word">{name}</span>
          {!row.staff.is_active && <ToneBadge tone="neutral">{t("status.inactive")}</ToneBadge>}
        </div>
        <span className="text-muted-foreground wrap-break-word">
          {row.staff.staff_code} · {displayPosition(row.staff, locale)}
        </span>
        {mark.note && !editing && <span className="wrap-break-word">{mark.note}</span>}
        {row.marked_by && (
          <span className="text-(length:--font-size-caption) text-muted-foreground">
            {t("day.markedBy", { name: row.marked_by.full_name })}
          </span>
        )}
        {error && <p className="text-(length:--font-size-caption) text-destructive">{error}</p>}
      </div>

      <div className="flex min-w-0 flex-col gap-(--space-2) md:items-end">
        <div role="group" aria-label={t("day.statusGroup", { name })} className="flex flex-wrap gap-(--space-2)">
          {MARK_STATUSES.map((status) => {
            const chosen = mark.status === status;
            return (
              <Button
                key={status}
                variant="outline"
                aria-pressed={chosen}
                disabled={readOnly || busy}
                onClick={() => onTap(status)}
                className={cn("px-(--space-3)", chosen && CHOSEN_CLASSES[MARK_TONES[status]])}
              >
                {t(`mark.${status}`)}
              </Button>
            );
          })}
        </div>
        {editing ? (
          <FormInput
            label={t("day.note", { name })}
            value={mark.note}
            onChange={(event) => onNote(event.target.value)}
            error={noteError}
            disabled={busy}
            containerClassName="w-full md:w-80"
          />
        ) : (
          !readOnly && (
            <Button variant="ghost" onClick={onOpenNote} disabled={busy} className="self-start px-(--space-3) md:self-end">
              {mark.note ? t("day.editNote") : t("day.addNote")}
            </Button>
          )
        )}
      </div>
    </li>
  );
}
