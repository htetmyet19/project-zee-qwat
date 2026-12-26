"use client";

import { useTranslations } from "next-intl";

import type { Lesson } from "../_lib/types";
import { Row, Rows, useDisplay } from "./ui";

/** One day's lessons in order. Any gap between two lessons is the lunch break. */
export function LessonList({ lessons }: { lessons: Lesson[] }) {
  const t = useTranslations("students");
  const show = useDisplay();
  const time = (from: string, to: string) => (
    <span className="tabular-nums">{show.digits(`${from}–${to}`)}</span>
  );

  return (
    <Rows>
      {lessons.flatMap((lesson, index) => {
        const before = lessons[index - 1];
        const row = (
          <Row
            key={lesson.period}
            title={t(`subjects.${lesson.subject}`)}
            detail={`${t("timetable.period", { number: show.digits(lesson.period) })} · ${show.text(lesson.teacher)}`}
            trailing={time(lesson.starts_at, lesson.ends_at)}
          />
        );
        return before && before.ends_at < lesson.starts_at
          ? [
              <Row
                key="lunch"
                title={<span className="text-muted-foreground">{t("timetable.lunch")}</span>}
                trailing={time(before.ends_at, lesson.starts_at)}
              />,
              row,
            ]
          : [row];
      })}
    </Rows>
  );
}
