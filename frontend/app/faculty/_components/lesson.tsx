"use client";

import type { ReactNode } from "react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import type { Lesson } from "@/app/faculty/_lib/types";

import { Row, StatusBadge } from "./ui";

export function attendanceHref(lesson: Pick<Lesson, "class" | "date" | "slot_id">): string {
  return `/faculty/attendance?date=${lesson.date}&class=${lesson.class.id}&slot=${lesson.slot_id}`;
}

export function LessonRow({ lesson, children }: { lesson: Lesson; children?: ReactNode }) {
  const { t, className, name, time, number } = useFacultyFormat();
  return (
    <Row>
      <div className="flex min-w-0 flex-1 basis-60 gap-(--space-4)">
        <span className="w-24 shrink-0 font-semibold">
          {time(lesson.starts)}
          <span className="block text-(length:--font-size-caption) font-normal text-muted-foreground">
            {t("timetable.period", { number: number(lesson.period) })}
          </span>
        </span>
        <span className="min-w-0">
          <span className="font-semibold">{className(lesson.class)}</span>
          <span className="block text-muted-foreground">
            {t("format.subjectRoom", { subject: name(lesson.subject.name), room: number(lesson.room) })}
          </span>
          {lesson.role !== "own" && lesson.other && (
            <span className="mt-(--space-1) flex flex-col gap-(--space-1)">
              <StatusBadge tone="info">{t(`timetable.${lesson.role}`, { name: name(lesson.other) })}</StatusBadge>
              {lesson.note && <span className="text-muted-foreground">{lesson.note}</span>}
            </span>
          )}
        </span>
      </div>
      {children}
    </Row>
  );
}
