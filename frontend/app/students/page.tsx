"use client";

import { useTranslations } from "next-intl";

import { useMe } from "@/services/auth";

import { LessonList } from "./_components/LessonList";
import { Card, HomeTile, QueryView, SampleNotice, useDisplay } from "./_components/ui";
import { todayInYangon, weekdayOf } from "./_lib/dates";
import { STUDENT_NAV } from "./_lib/nav";
import { useRequests } from "./_lib/requests";
import { summarizeAttendance } from "./_lib/school-rules";
import { useAttendance, useDetails, useExams, useInvoices, useNotices, useTimetable } from "./_lib/services";
import { feeTotals, upcomingExams } from "./_lib/summaries";

type Fact = { fact?: string; urgent?: boolean };

export default function StudentHomePage() {
  const t = useTranslations("students.home");
  const tNav = useTranslations("nav");
  const tSubject = useTranslations("students.subjects");
  const show = useDisplay();
  const { data: me } = useMe();
  const details = useDetails();
  const timetable = useTimetable();
  const attendance = useAttendance();
  const exams = useExams();
  const invoices = useInvoices();
  const notices = useNotices();
  const requests = useRequests(1);

  const today = todayInYangon();
  const holiday = timetable.data?.holidays.find(({ date }) => date === today);
  const lessons = holiday ? [] : (timetable.data?.lessons.filter(({ weekday }) => weekday === weekdayOf(today)) ?? []);

  // A fact stays empty until its data arrives, and if it fails to load.
  const facts: Record<string, Fact> = {};
  if (timetable.data) {
    facts.timetable = {
      fact: lessons.length > 0 ? t("startsAt", { time: show.digits(lessons[0].starts_at) }) : t("noSchool"),
    };
  }
  if (attendance.data) {
    const { percent, belowMinimum } = summarizeAttendance(attendance.data);
    if (percent !== null) {
      facts.attendance = { fact: t("attendance", { percent: show.percent(percent) }), urgent: belowMinimum };
    }
  }
  if (exams.data) {
    const next = upcomingExams(exams.data, today)[0]?.papers[0];
    facts.examsResults = {
      fact: next ? t("nextExam", { subject: tSubject(next.subject), date: show.date(next.date) }) : t("noExam"),
    };
  }
  if (invoices.data) {
    const { balance, overdue } = feeTotals(invoices.data, today);
    facts.fees = {
      fact: balance > 0 ? t("toPay", { amount: show.money(balance) }) : t("allPaid"),
      urgent: overdue > 0,
    };
  }
  if (requests.data) {
    const waiting = requests.data.results.filter(({ status }) => status === "pending").length;
    facts.requests = { fact: waiting > 0 ? t("waiting", { count: show.digits(waiting) }) : t("askLeave") };
  }
  if (notices.data?.[0]) {
    facts.notices = { fact: show.text(notices.data[0].title) };
  }
  if (details.data) {
    facts.details = { fact: t("class", { grade: details.data.grade, section: details.data.section }) };
  }

  return (
    <>
      <div>
        <h1 className="min-h-[1.5em] text-(length:--font-size-page) font-semibold">
          {me ? t("greeting", { name: me.full_name }) : null}
        </h1>
        <p className="text-muted-foreground">{show.date(today)}</p>
      </div>
      <SampleNotice />
      <ul className="grid gap-(--space-3) sm:grid-cols-2">
        {STUDENT_NAV.filter(({ key }) => key !== "home").map(({ key, href, icon }) => (
          <li key={key} className="grid min-w-0">
            <HomeTile href={href} icon={icon} label={tNav(key)} {...facts[key]} />
          </li>
        ))}
      </ul>
      <Card title={t("today")}>
        <QueryView
          query={timetable}
          isEmpty={() => lessons.length === 0}
          empty={holiday ? t("holiday", { name: show.text(holiday.name) }) : t("weekend")}
        >
          {() => <LessonList lessons={lessons} />}
        </QueryView>
      </Card>
    </>
  );
}
