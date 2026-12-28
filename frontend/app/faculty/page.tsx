"use client";

import { CalendarCheck, ClipboardList, Palmtree, PenLine, Presentation, TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { clockParts } from "@/app/faculty/_lib/dates";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { AttendanceSession, ClassRef, Dashboard } from "@/app/faculty/_lib/types";

import { FacultySearch } from "./_components/FacultySearch";
import { Card, EmptyState, QueryState, Row, Rows } from "./_components/ui";

const attendanceHref = (item: ClassRef) => `/faculty/attendance?class=${item.id}`;

export default function FacultyHomePage() {
  const portal = useTranslations("portal");
  const { t, name, date } = useFacultyFormat();
  const query = useFacultyQuery<Dashboard>("dashboard/");

  return (
    <>
      <h1 className="sr-only">{portal("title", { portal: portal("names.faculty") })}</h1>
      {/* Moves to the top bar once the shared header can take a portal's own search box. */}
      <div className="mb-(--space-6)">
        <FacultySearch />
      </div>
      <QueryState query={query}>
        {(data) => {
          const next = data.attendance.find((item) => !item.submitted);
          return (
            <div className="flex flex-col gap-(--space-6)">
              <p>
                <span className="text-(length:--font-size-page) font-semibold">
                  {t(`home.greeting.${clockParts(data.now.slice(11)).part}`, { name: name(data.name) })}
                </span>
                <span className="block text-muted-foreground">{date(data.now)}</span>
              </p>
              {!data.has_term && <Card>{t("home.noTerm")}</Card>}
              {next && <NextAttendance item={next.class} />}
              <Tasks data={data} />
              {data.has_term && <TodayAttendance sessions={data.attendance} />}
            </div>
          );
        }}
      </QueryState>
    </>
  );
}

/** The one thing to do now. The only place on the page that uses the yellow highlight. */
function NextAttendance({ item }: { item: ClassRef }) {
  const { t, name, room } = useFacultyFormat();
  return (
    <section className="flex flex-wrap items-center justify-between gap-(--space-4) rounded-(--card-radius) bg-primary p-(--card-padding) text-primary-foreground">
      <div className="min-w-0">
        <p className="font-medium">{t("home.notSubmitted")}</p>
        <h2 className="text-(length:--font-size-page) font-semibold">{name(item.name)}</h2>
        {item.room && <p>{room(item.room)}</p>}
      </div>
      <Button
        asChild
        className="h-12 bg-(--highlight) px-(--space-6) font-semibold text-(--on-highlight) hover:bg-(--active-bg) focus-visible:ring-(--on-primary)"
      >
        <Link href={attendanceHref(item)}>{t("home.takeAttendance")}</Link>
      </Button>
    </section>
  );
}

function TodayAttendance({ sessions }: { sessions: AttendanceSession[] }) {
  const { t, name } = useFacultyFormat();
  return (
    <Card title={t("home.todayAttendance")}>
      {sessions.length === 0 ? (
        <EmptyState title={t("home.noAttendance")} />
      ) : (
        <Rows>
          {sessions.map((item) => (
            <Row key={item.class.id}>
              <span className="font-semibold">{name(item.class.name)}</span>
              <Link
                href={attendanceHref(item.class)}
                className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-0"
              >
                {t(item.submitted ? "home.viewAttendance" : "home.takeAttendance")}
              </Link>
            </Row>
          ))}
        </Rows>
      )}
    </Card>
  );
}

/** Everyday tasks as large buttons. Each says what is waiting, so no separate counters are needed. */
function Tasks({ data }: { data: Dashboard }) {
  const { t, number, range } = useFacultyFormat();
  const { attendance, homework_to_check: homework, marks_to_enter: papers, leave } = data;
  const done = attendance.filter((item) => item.submitted).length;
  const marksLeft = papers.reduce((total, paper) => total + paper.left, 0);
  const tasks = [
    {
      href: "/faculty/attendance",
      icon: CalendarCheck,
      label: t("home.tasks.attendance"),
      note:
        attendance.length > 0 &&
        t("home.attendanceDone", { done: number(done), total: number(attendance.length) }),
      waiting: done < attendance.length,
    },
    {
      href: "/faculty/assignments",
      icon: ClipboardList,
      label: t("home.tasks.homework"),
      note: homework > 0 && t("home.toCheck", { count: number(homework) }),
      waiting: homework > 0,
    },
    {
      href: papers.length === 1 ? `/faculty/marks/${papers[0].id}` : "/faculty/marks",
      icon: PenLine,
      label: t("home.tasks.marks"),
      note: papers.length > 0 && (marksLeft > 0 ? t("home.left", { count: number(marksLeft) }) : t("home.readyToSend")),
      waiting: papers.length > 0,
    },
    { href: "/faculty/classes", icon: Presentation, label: t("home.tasks.classes") },
    { href: "/faculty/progress", icon: TrendingUp, label: t("home.tasks.progress") },
    {
      href: "/faculty/leave",
      icon: Palmtree,
      label: t("home.tasks.leave"),
      note: leave && `${t(`status.${leave.status}`)} · ${range(leave.starts_on, leave.ends_on)}`,
    },
  ];
  return (
    <nav aria-label={t("home.tasksTitle")}>
      <ul className="grid grid-cols-2 gap-(--space-3) lg:grid-cols-3">
        {tasks.map(({ href, icon: Icon, label, note, waiting }) => (
          <li key={label}>
            <Link
              href={href}
              className="flex h-full min-h-24 flex-col gap-(--space-2) rounded-(--card-radius) border bg-card p-(--space-4) outline-none hover:bg-(--hover-bg) focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-row sm:items-center sm:gap-(--space-4)"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-(--button-radius) bg-(--active-bg) text-(--active-text)">
                <Icon aria-hidden className="size-6" />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-semibold">{label}</span>
                {note && (
                  <span className={waiting ? "block font-medium text-(--warning)" : "block text-muted-foreground"}>
                    {note}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
