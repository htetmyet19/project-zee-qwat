"use client";

import { Suspense } from "react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useUrlValues } from "@/app/faculty/_lib/hooks/use-url-values";
import { addDays, dateOrNothing, weekOf } from "@/app/faculty/_lib/dates";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { TeacherContext, Timetable } from "@/app/faculty/_lib/types";

import { DayStepper } from "../_components/DayStepper";
import { RequestDialog, RequestHistory } from "../_components/dialogs";
import { LessonRow } from "../_components/lesson";
import { Card, Choice, EmptyState, Loading, PageHeader, QueryState, Rows, ToneBadge } from "../_components/ui";

export default function TimetablePage() {
  // Reading the address needs a Suspense boundary.
  return (
    <Suspense fallback={<Loading />}>
      <TimetableContent />
    </Suspense>
  );
}

function TimetableContent() {
  const { t, date: showDate, className } = useFacultyFormat();
  const context = useFacultyQuery<TeacherContext>("context/");
  return (
    <>
      <PageHeader title={t("timetable.title")} />
      <div className="flex flex-col gap-(--space-6)">
        <QueryState query={context}>{({ today }) => <Lessons today={today} />}</QueryState>
        <RequestHistory
          kind="schedule_change"
          title={t("timetable.requests")}
          describe={(item) => (
            <p className="font-medium">
              {t("format.classDate", {
                class: className({ grade: Number(item.payload.grade), section: String(item.payload.section) }),
                date: showDate(String(item.payload.date)),
              })}
            </p>
          )}
        />
      </div>
    </>
  );
}

function Lessons({ today }: { today: string }) {
  const { t, date: showDate, range } = useFacultyFormat();
  const [url, setUrl] = useUrlValues();
  const view = url("view") === "week" ? "week" : "day";
  const date = dateOrNothing(url("date")) || today;
  const [start, end] = view === "day" ? [date, date] : weekOf(date);
  const query = useFacultyQuery<Timetable>(`timetable/?start=${start}&end=${end}`);
  const goTo = (day: string) => setUrl({ date: day === today ? "" : day });

  return (
    <>
      <Choice
        label={t("timetable.view")}
        value={view}
        onChange={(next) => setUrl({ view: next === "week" ? "week" : "" })}
        options={[
          { value: "day", label: t("timetable.day") },
          { value: "week", label: t("timetable.week") },
        ]}
      />
      <DayStepper
        label={view === "day" ? showDate(date) : range(start, end)}
        date={date}
        today={today}
        step={view === "day" ? 1 : 7}
        onChange={goTo}
      />
      <QueryState query={query}>
        {({ lessons }) =>
          view === "day" ? (
            <Card>
              {lessons.length === 0 ? (
                <EmptyState title={t("timetable.none")} />
              ) : (
                <Rows>
                  {lessons.map((lesson) => (
                    <LessonRow key={lesson.slot_id} lesson={lesson}>
                      {date >= today && lesson.role !== "covered" && (
                        <RequestDialog
                          kind="schedule_change"
                          values={{ slot_id: lesson.slot_id, date }}
                          trigger={t("timetable.requestChange")}
                          title={t("timetable.requestChange")}
                          description={t("timetable.requestHint", { date: showDate(date) })}
                        />
                      )}
                    </LessonRow>
                  ))}
                </Rows>
              )}
            </Card>
          ) : (
            <div className="grid gap-(--space-4) lg:grid-cols-2 2xl:grid-cols-3">
              {Array.from({ length: 7 }, (_, index) => addDays(start, index)).map((day) => {
                const items = lessons.filter((lesson) => lesson.date === day);
                return (
                  <Card
                    key={day}
                    title={showDate(day)}
                    action={day === today ? <ToneBadge tone="info">{t("timetable.today")}</ToneBadge> : undefined}
                  >
                    {items.length === 0 ? (
                      <EmptyState title={t("timetable.none")} />
                    ) : (
                      <Rows>
                        {items.map((lesson) => (
                          <LessonRow key={lesson.slot_id} lesson={lesson} />
                        ))}
                      </Rows>
                    )}
                  </Card>
                );
              })}
            </div>
          )
        }
      </QueryState>
    </>
  );
}
