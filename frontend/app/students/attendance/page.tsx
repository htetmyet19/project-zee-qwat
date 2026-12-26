"use client";

import { useTranslations } from "next-intl";

import { Card, Facts, PageHeader, QueryView, RequestLink, Row, Rows, SampleNotice, StatusBadge, useDisplay } from "../_components/ui";
import { MINIMUM_ATTENDANCE, summarizeAttendance } from "../_lib/school-rules";
import { useAttendance } from "../_lib/services";

export default function AttendancePage() {
  const t = useTranslations("students.attendance");
  const tStatus = useTranslations("students.status");
  const show = useDisplay();
  const attendance = useAttendance();

  return (
    <>
      <PageHeader page="attendance" />
      <SampleNotice />
      <QueryView query={attendance} isEmpty={(days) => days.length === 0}>
        {(days) => {
          const { counts, attended, percent, belowMinimum } = summarizeAttendance(days);
          const missed = days.filter(({ status }) => status !== "present").reverse();
          const minimum = show.percent(MINIMUM_ATTENDANCE);
          return (
            <>
              <Card>
                <p className="text-4xl font-semibold tabular-nums">{show.percent(percent ?? 0)}</p>
                <p className="mt-(--space-2) font-medium">
                  {t("summary", { attended: show.digits(attended), total: show.digits(days.length) })}
                </p>
                <p className="text-muted-foreground">{t("since", { date: show.date(days[0].date) })}</p>
                <p className={`mt-(--space-3) font-medium ${belowMinimum ? "text-(--error)" : "text-(--success)"}`}>
                  {t(belowMinimum ? "low" : "enough", { minimum })}
                </p>
                <div className="mt-(--space-4) border-t pt-(--space-4)">
                  <Facts
                    compact
                    items={(["present", "late", "absent", "excused"] as const).map((status) => [
                      tStatus(status),
                      show.digits(t("days", { count: counts[status] })),
                    ])}
                  />
                </div>
              </Card>
              <Card title={t("missed")}>
                {missed.length === 0 ? (
                  <p className="text-muted-foreground">{t("allPresent")}</p>
                ) : (
                  <Rows>
                    {missed.map(({ date, status }) => (
                      <Row key={date} title={show.date(date)} trailing={<StatusBadge status={status} />} />
                    ))}
                  </Rows>
                )}
              </Card>
              <RequestLink type="attendance_correction" label={t("correct")} />
            </>
          );
        }}
      </QueryView>
    </>
  );
}
