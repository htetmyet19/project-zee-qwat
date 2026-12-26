"use client";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { LeavePage } from "@/app/faculty/_lib/types";

import { RequestDialog, RequestRow } from "../_components/dialogs";
import { LessonRow } from "../_components/lesson";
import { Card, Disclosure, EmptyState, PageHeader, QueryState, Row, Rows, Status } from "../_components/ui";

const LEAVE_TYPES = ["casual", "medical", "earned", "other"];

export default function LeaveRequestsPage() {
  const { t, number, date, range, time } = useFacultyFormat();
  const query = useFacultyQuery<LeavePage>("leave/");
  return (
    <>
      <PageHeader
        title={t("leave.title")}
        action={
          <RequestDialog
            kind="leave"
            fields={[
              {
                name: "leave_type",
                label: t("leave.type"),
                type: "select",
                options: LEAVE_TYPES.map((value) => ({ value, label: t(`leave.types.${value}`) })),
              },
              { name: "starts_on", label: t("leave.from"), type: "date" },
              { name: "ends_on", label: t("leave.to"), type: "date" },
              { name: "file_id", label: t("leave.document"), type: "file", required: false },
            ]}
            trigger={t("leave.request")}
            title={t("leave.request")}
            variant="default"
          />
        }
      />
      <QueryState query={query}>
        {(data) => (
          <div className="flex flex-col gap-(--space-6)">
            <Card title={t("leave.requests")}>
              {data.requests.length === 0 ? (
                <EmptyState>{t("requests.none")}</EmptyState>
              ) : (
                <Rows>
                  {data.requests.map((item) => (
                    <RequestRow key={item.id} item={item}>
                      <p className="font-semibold">
                        {t(`leave.types.${item.payload.leave_type}`)} ·{" "}
                        {range(String(item.payload.starts_on), String(item.payload.ends_on))}
                      </p>
                      {item.lessons && item.lessons.length > 0 && (
                        <Disclosure label={t("leave.affected", { count: number(item.lessons.length) })}>
                          <Rows>
                            {item.lessons.map((lesson) => (
                              <LessonRow key={`${lesson.date}${lesson.slot_id}`} lesson={lesson}>
                                <span className="text-muted-foreground">{date(lesson.date)}</span>
                              </LessonRow>
                            ))}
                          </Rows>
                        </Disclosure>
                      )}
                    </RequestRow>
                  ))}
                </Rows>
              )}
            </Card>
            {data.balances && (
              <Card title={t("leave.balances")}>
                <Rows>
                  {data.balances.map((row) => (
                    <Row key={row.leave_type}>
                      <span className="font-medium">{t(`leave.types.${row.leave_type}`)}</span>
                      <span>
                        {t("leave.balance", { left: number(row.allowed - row.used), allowed: number(row.allowed) })}
                      </span>
                    </Row>
                  ))}
                </Rows>
              </Card>
            )}
            <Card>
              <Disclosure label={t("leave.attendance")}>
                {data.attendance.length === 0 ? (
                  <EmptyState>{t("leave.noAttendance")}</EmptyState>
                ) : (
                  <Rows>
                    {data.attendance.map((day) => (
                      <Row key={day.date}>
                        <span>
                          <span className="font-medium">{date(day.date)}</span>
                          {day.checked_in && (
                            <span className="block text-muted-foreground">
                              {t("leave.checkedIn", { time: time(day.checked_in) })}
                            </span>
                          )}
                        </span>
                        <Status value={day.status} />
                      </Row>
                    ))}
                  </Rows>
                )}
              </Disclosure>
            </Card>
          </div>
        )}
      </QueryState>
    </>
  );
}
