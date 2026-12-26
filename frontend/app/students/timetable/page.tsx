"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { LessonList } from "../_components/LessonList";
import { Card, PageHeader, QueryView, SampleNotice, useDisplay } from "../_components/ui";
import { todayInYangon, weekdayOf } from "../_lib/dates";
import { useTimetable } from "../_lib/services";

const SCHOOL_WEEK = [1, 2, 3, 4, 5];

export default function TimetablePage() {
  const t = useTranslations("students.timetable");
  const tHome = useTranslations("students.home");
  const show = useDisplay();
  const timetable = useTimetable();
  const date = todayInYangon();
  const today = weekdayOf(date);
  // At the weekend, start from Monday.
  const [selected, setSelected] = useState(today <= 5 ? today : 1);
  const holiday = timetable.data?.holidays.find((item) => item.date === date);

  return (
    <>
      <PageHeader page="timetable" />
      <SampleNotice />
      {holiday && <p className="font-medium">{tHome("holiday", { name: show.text(holiday.name) })}</p>}
      <div role="group" aria-label={t("choose")} className="grid grid-cols-2 gap-(--space-2) sm:grid-cols-5">
        {SCHOOL_WEEK.map((day) => (
          <Button
            key={day}
            className="h-11"
            variant={selected === day ? "default" : "outline"}
            aria-pressed={selected === day}
            onClick={() => setSelected(day)}
          >
            {show.weekday(day)}
          </Button>
        ))}
      </div>
      <Card title={selected === today ? `${show.weekday(selected)} (${t("today")})` : show.weekday(selected)}>
        <QueryView query={timetable} isEmpty={({ lessons }) => !lessons.some(({ weekday }) => weekday === selected)}>
          {({ lessons }) => <LessonList lessons={lessons.filter(({ weekday }) => weekday === selected)} />}
        </QueryView>
      </Card>
    </>
  );
}
