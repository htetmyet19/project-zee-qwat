"use client";

// The Attendance tab's Month view: one month's figures per person (present,
// late, absent, on leave, gaps), whether it is open or closed, and "Close
// month" behind a confirm (a closed month can't be reopened). The month lives
// in the URL (?year=&month=, written without zero padding), the current month
// (Asia/Yangon) when absent, broken or in the future; "Next month" stops there.

import { CalendarCheck, ChevronLeft, ChevronRight, ShieldAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api";
import { asLocale, formatDay, yangonToday } from "@/lib/finance-oversight";
import {
  displayName,
  formatMonth,
  isAfterMonth,
  MARK_STATUSES,
  monthBounds,
  monthOf,
  peopleWithGaps,
  readStaffPageFilters,
  shiftMonth,
  staffMessageText,
  type YearMonth,
} from "@/lib/staff-helpers";
import { useCloseStaffMonth, useStaffMonth } from "@/services/staff";
import type { MonthRow } from "@/types/staff";

// The API's range for `year`.
const FIRST_MONTH: YearMonth = { year: 2000, month: 1 };

function sameMonth(a: YearMonth, b: YearMonth): boolean {
  return a.year === b.year && a.month === b.month;
}

export function MonthView() {
  const t = useTranslations("admin.staff");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const reasonId = useId();
  const { filters, setFilters } = useUrlFilters(readStaffPageFilters);

  const today = yangonToday();
  const current = monthOf(today);
  const asked: YearMonth = { year: Number(filters.year), month: Number(filters.month) };
  const shown =
    filters.year && filters.month && !isAfterMonth(asked, current) && !isAfterMonth(FIRST_MONTH, asked) ? asked : current;
  const { year, month } = shown;
  const monthLabel = formatMonth(year, month, locale);

  const query = useStaffMonth(year, month);
  const close = useCloseStaffMonth();
  const closingRef = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [closedNotice, setClosedNotice] = useState(false);

  // Another month: drop the last month's notice (React's "adjust state when a prop changes").
  const [shownKey, setShownKey] = useState(`${year}-${month}`);
  if (shownKey !== `${year}-${month}`) {
    setShownKey(`${year}-${month}`);
    setClosedNotice(false);
  }

  function go(delta: number) {
    const next = shiftMonth(shown, delta);
    // The current month is the default, so it stays out of the URL. No zero padding: the URL reader refuses "01".
    setFilters(sameMonth(next, current) ? { year: "", month: "" } : { year: String(next.year), month: String(next.month) });
  }

  function openConfirm() {
    setCloseError(null);
    setConfirming(true);
  }

  function confirmClose() {
    if (closingRef.current) return;
    closingRef.current = true;
    setCloseError(null);
    close.mutate(
      { year, month },
      {
        onSuccess: () => {
          setConfirming(false);
          setClosedNotice(true);
        },
        onError: (err) => {
          const detail =
            err instanceof ApiError && typeof err.data === "object" && err.data !== null
              ? (err.data as { detail?: unknown }).detail
              : undefined;
          setCloseError(typeof detail === "string" ? staffMessageText(detail, t, locale) : t("genericError"));
        },
        onSettled: () => {
          closingRef.current = false;
        },
      },
    );
  }

  const picker = (
    <div className="flex items-center gap-(--space-2)">
      <Button
        variant="outline"
        onClick={() => go(-1)}
        disabled={sameMonth(shown, FIRST_MONTH)}
        className="min-w-(--button-height) px-(--space-2) sm:px-(--space-3)"
      >
        <ChevronLeft aria-hidden />
        {/* Icon-only on phones, so the picker fits one line at 390 px; screen readers still hear the text. */}
        <span className="sr-only sm:not-sr-only">{t("month.previous")}</span>
      </Button>
      <h2 className="min-w-0 text-center text-(length:--font-size-section) font-semibold sm:min-w-44">{monthLabel}</h2>
      <Button
        variant="outline"
        onClick={() => go(1)}
        disabled={sameMonth(shown, current)}
        className="min-w-(--button-height) px-(--space-2) sm:px-(--space-3)"
      >
        <span className="sr-only sm:not-sr-only">{t("month.next")}</span>
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );

  const data = query.data;
  if (data === undefined) {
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
        {picker}
        {body}
      </div>
    );
  }

  const gapCount = peopleWithGaps(data.rows);
  const reason =
    data.closed || data.can_close
      ? null
      : today < monthBounds(year, month).last
        ? t("messages.closeTooEarly")
        : t("messages.nothingMarked");

  const columns: DataTableColumn<MonthRow>[] = [
    {
      key: "name",
      header: t("month.columns.name"),
      cell: (row) => <span className="font-medium wrap-break-word">{displayName(row.staff, locale)}</span>,
      className: "min-w-40 whitespace-normal",
    },
    ...MARK_STATUSES.map((status) => ({
      key: status,
      header: t(`mark.${status}`),
      cell: (row: MonthRow) => row[status],
      className: "text-right tabular-nums",
    })),
    {
      key: "gaps",
      header: t("month.columns.gaps"),
      cell: (row) => (row.gaps > 0 ? <ToneBadge tone="warning">{row.gaps}</ToneBadge> : row.gaps),
      className: "text-right tabular-nums",
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-(--space-4)">
      <div className="flex flex-col gap-(--space-3) sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        {picker}
        <div className="flex flex-wrap items-center gap-(--space-2)">
          {data.closed ? (
            <ToneBadge tone="success">{t("month.closed")}</ToneBadge>
          ) : (
            <ToneBadge tone="info">{t("month.open")}</ToneBadge>
          )}
          {data.closed && data.closed_by && data.closed_at && (
            <span className="text-muted-foreground wrap-break-word">
              {t("month.closedBy", {
                name: data.closed_by.full_name,
                date: formatDay(yangonToday(new Date(data.closed_at)), asLocale(locale)),
              })}
            </span>
          )}
        </div>
      </div>

      {closedNotice && (
        <p role="status" className="text-(--success)">
          {t("month.closedDone", { month: monthLabel })}
        </p>
      )}

      {data.rows.length === 0 ? (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={CalendarCheck}
            title={t("month.empty.title")}
            description={t("month.empty.description")}
            action={
              <Button
                variant="outline"
                onClick={() => setFilters({ view: "", date: "", year: "", month: "" })}
                className="px-(--space-4)"
              >
                {t("month.openDay")}
              </Button>
            }
          />
        </section>
      ) : (
        <>
          <div className="flex flex-col gap-(--space-1)">
            <p className="font-medium">{t("month.schoolDaysMarked", { count: data.school_days_marked })}</p>
            <p className="text-muted-foreground">{t("month.schoolDaysHint")}</p>
          </div>

          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(row) => row.staff.id}
            isLoading={false}
            caption={t("month.caption", { month: monthLabel })}
            empty={null}
          />

          {!data.closed && (
            <div className="flex flex-col gap-(--space-2) sm:flex-row sm:items-center sm:justify-end">
              {reason && (
                <p id={reasonId} className="text-muted-foreground sm:order-first sm:mr-auto">
                  {reason}
                </p>
              )}
              <Button
                onClick={openConfirm}
                disabled={!data.can_close}
                aria-describedby={reason ? reasonId : undefined}
                className="px-(--space-4)"
              >
                {t("month.close")}
              </Button>
            </div>
          )}
        </>
      )}

      <Modal
        open={confirming}
        onOpenChange={(open) => {
          if (!open && !close.isPending) setConfirming(false);
        }}
        title={t("month.closeTitle", { month: monthLabel })}
        size="sm"
        hideCloseButton={close.isPending}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setConfirming(false)}
              disabled={close.isPending}
              className="px-(--space-4)"
            >
              {tCommon("cancel")}
            </Button>
            <Button onClick={confirmClose} disabled={close.isPending} className="px-(--space-4)">
              {close.isPending ? t("month.closing") : t("month.confirmClose")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-(--space-2)">
          <p>{gapCount === 0 ? t("month.closeNoGaps") : t("month.closeGaps", { count: gapCount })}</p>
          <p>{t("month.closePayroll")}</p>
          <p className="font-medium">{t("month.closeFinal")}</p>
          {closeError && (
            <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
              {closeError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
