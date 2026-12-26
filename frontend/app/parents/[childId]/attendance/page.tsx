import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { AttendanceMinimum } from "../../_components/AttendanceMinimum";
import { Card } from "../../_components/Card";
import { AttendanceBadge } from "../../_components/StatusBadge";
import { ATTENDANCE_RULES } from "../../_lib/attendance-rules";
import { getAttendance } from "../../_lib/data";
import { getText, useText } from "../../_lib/format";
import type { AttendanceMonth, AttendanceRecord, AttendanceSummary, YearAttendance } from "../../_lib/types";

const STATUSES = ["present", "late", "absent", "excused"] as const;

export default async function AttendancePage({
  params,
  searchParams,
}: PageProps<"/parents/[childId]/attendance">) {
  const { childId } = await params;
  const { month } = await searchParams;
  const data = await getAttendance(childId, typeof month === "string" ? month : undefined);
  const { t, formatMonth } = await getText();

  return (
    <div className="flex flex-col gap-(--space-6)">
      <h1 className="text-(length:--font-size-page) font-semibold">{t("attendance.title")}</h1>
      <YearCard year={data.year} />
      <MonthNav childId={childId} data={data} />
      {data.records.length > 0 ? (
        <div className="grid items-start gap-(--space-4) @3xl:grid-cols-2">
          <SummaryCard summary={data.summary} />
          <RecordsCard records={data.records} />
        </div>
      ) : (
        <p className="rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
          {t("attendance.empty", { month: formatMonth(data.month) })}
        </p>
      )}
    </div>
  );
}

function MonthNav({ childId, data }: { childId: string; data: AttendanceMonth }) {
  const { t, formatMonth } = useText();
  const href = (month: string | null) => month && `/parents/${childId}/attendance?month=${month}`;

  return (
    <div className="flex items-center justify-between gap-(--space-3)">
      <MonthButton href={href(data.previousMonth)}>
        <ChevronLeft aria-hidden />
        <MonthButtonText>{t("attendance.previousMonth")}</MonthButtonText>
      </MonthButton>
      <h2 className="text-center text-(length:--font-size-section) font-semibold">
        {formatMonth(data.month)}
      </h2>
      <MonthButton href={href(data.nextMonth)}>
        <MonthButtonText>{t("attendance.nextMonth")}</MonthButtonText>
        <ChevronRight aria-hidden />
      </MonthButton>
    </div>
  );
}

/** A link to a month with records, or a disabled button when there is none. */
function MonthButton({ href, children }: { href: string | null; children: ReactNode }) {
  return href ? (
    <Button asChild variant="outline" className="min-w-(--button-height)">
      <Link href={href}>{children}</Link>
    </Button>
  ) : (
    <Button variant="outline" className="min-w-(--button-height)" disabled>
      {children}
    </Button>
  );
}

/** Only the arrow shows in narrow spaces; screen readers always get the text. */
function MonthButtonText({ children }: { children: string }) {
  return <span className="sr-only @md:not-sr-only">{children}</span>;
}

/** Only the year is compared with the school minimum, never a single month. */
function YearCard({ year }: { year: YearAttendance }) {
  const { t } = useText();

  return (
    <Card title={t("attendance.yearSoFar")}>
      <Rate summary={year} />
      <AttendanceMinimum year={year} />
      <p className="mt-(--space-3) text-muted-foreground">
        {t(ATTENDANCE_RULES.lateCounts ? "attendance.lateCounts" : "attendance.lateDoesNotCount")}{" "}
        {t(ATTENDANCE_RULES.excusedCounts ? "attendance.excusedCounts" : "attendance.excusedDoesNotCount")}
      </p>
    </Card>
  );
}

function Rate({ summary }: { summary: AttendanceSummary }) {
  const { t } = useText();

  return (
    <>
      <p className="text-(length:--font-size-page) font-semibold tabular-nums">
        {summary.rate === null
          ? t("dashboard.attendance.noRate")
          : t("dashboard.attendance.rate", { rate: summary.rate })}
      </p>
      <p className="text-muted-foreground">
        {t("dashboard.attendance.caption", { attended: summary.attended, total: summary.total })}
      </p>
    </>
  );
}

function SummaryCard({ summary }: { summary: AttendanceSummary }) {
  const { t } = useText();

  return (
    <Card title={t("attendance.summary")}>
      <Rate summary={summary} />
      <dl className="mt-(--space-4) divide-y border-t">
        {STATUSES.map((status) => (
          <div key={status} className="flex items-center justify-between gap-(--space-3) py-(--space-2)">
            <dt>
              <AttendanceBadge status={status} />
            </dt>
            <dd className="font-medium tabular-nums">{summary[status]}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function RecordsCard({ records }: { records: AttendanceRecord[] }) {
  const { t, formatDay } = useText();

  return (
    <Card title={t("attendance.records")}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-0">{t("attendance.date")}</TableHead>
            <TableHead className="pr-0 text-right">{t("attendance.status")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.map((record) => (
            <TableRow key={record.date}>
              <TableCell className="pl-0">{formatDay(record.date)}</TableCell>
              <TableCell className="pr-0 text-right">
                <AttendanceBadge status={record.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
