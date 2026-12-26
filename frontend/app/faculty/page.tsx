"use client";

import { CalendarCheck, CalendarClock, ClipboardList, MessageSquare, Palmtree, PenLine } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { clockParts } from "@/app/faculty/_lib/dates";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { Dashboard, DashboardLesson, TeacherContext } from "@/app/faculty/_lib/types";

import { FacultySearch } from "./_components/FacultySearch";
import { attendanceHref, LessonRow } from "./_components/lesson";
import { NoticeRow } from "./_components/NoticeRow";
import { Card, EmptyState, QueryState, Rows } from "./_components/ui";

export default function FacultyHomePage() {
  const portal = useTranslations("portal");
  const { t, name, date } = useFacultyFormat();
  const query = useFacultyQuery<Dashboard>("dashboard/");
  const { data: context } = useFacultyQuery<TeacherContext>("context/");

  return (
    <>
      <h1 className="sr-only">{portal("title", { portal: portal("names.faculty") })}</h1>
      {/* Moves to the top bar once the shared header can take a portal's own search box. */}
      <div className="mb-(--space-6)">
        <FacultySearch />
      </div>
      <QueryState query={query}>
        {(data) => (
          <div className="flex flex-col gap-(--space-6)">
            <p>
              <span className="text-(length:--font-size-page) font-semibold">
                {context
                  ? t(`home.greeting.${clockParts(data.now.slice(11)).part}`, { name: name(context.name) })
                  : " "}
              </span>
              <span className="block text-muted-foreground">{date(data.now)}</span>
            </p>
            {data.has_term ? <Focus data={data} /> : <Card>{t("home.noTerm")}</Card>}
            <Tasks data={data} />
            <div className="grid items-start gap-(--space-6) lg:grid-cols-2">
              <Card
                title={t("home.todayClasses")}
                action={<TextLink href="/faculty/timetable?view=week">{t("home.week")}</TextLink>}
              >
                {data.lessons.length === 0 ? (
                  <EmptyState>{t("home.noClasses")}</EmptyState>
                ) : (
                  <Rows>
                    {data.lessons.map((lesson, index) => (
                      <LessonRow key={lesson.slot_id} lesson={lesson}>
                        {/* Attendance once a day: only the class's first lesson asks for it. */}
                        {lesson.attendance &&
                          (context?.attendance_mode === "period" ||
                            data.lessons.findIndex((other) => other.class.id === lesson.class.id) === index) && (
                            <AttendanceLink lesson={lesson} />
                          )}
                      </LessonRow>
                    ))}
                  </Rows>
                )}
              </Card>
              <Card
                title={t("home.notices")}
                action={<TextLink href="/faculty/announcements">{t("home.allNotices")}</TextLink>}
              >
                {data.notices.length === 0 ? (
                  <EmptyState>{t("announcements.none")}</EmptyState>
                ) : (
                  <Rows>
                    {data.notices.slice(0, 2).map((notice) => (
                      <NoticeRow key={notice.id} notice={notice} />
                    ))}
                  </Rows>
                )}
              </Card>
            </div>
          </div>
        )}
      </QueryState>
    </>
  );
}

function TextLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-0"
    >
      {children}
    </Link>
  );
}

function AttendanceLink({ lesson }: { lesson: DashboardLesson }) {
  const { t } = useFacultyFormat();
  return (
    <TextLink href={attendanceHref(lesson)}>
      {lesson.attendance === "submitted" ? t("home.viewAttendance") : t("home.takeAttendance")}
    </TextLink>
  );
}

/** The one thing to do now. The only place on the page that uses the yellow highlight. */
function Focus({ data }: { data: Dashboard }) {
  const { t, className, name, time, date, number } = useFacultyFormat();
  const lesson = data.focus;
  if (!lesson) {
    return <Card>{t("home.noUpcoming")}</Card>;
  }
  return (
    <section className="flex flex-wrap items-center justify-between gap-(--space-4) rounded-(--card-radius) bg-primary p-(--card-padding) text-primary-foreground">
      <div className="min-w-0">
        <p className="font-medium">{t(`home.focus.${lesson.when}`)}</p>
        <h2 className="text-(length:--font-size-page) font-semibold">
          {t("format.classSubject", { class: className(lesson.class), subject: name(lesson.subject.name) })}
        </h2>
        <p>
          {lesson.when === "later" && `${date(lesson.date)} · `}
          {t("format.timeRoom", { from: time(lesson.starts), to: time(lesson.ends), room: number(lesson.room) })}
        </p>
        {lesson.attendance && <p className="mt-(--space-2)">{t(`home.attendanceState.${lesson.attendance}`)}</p>}
      </div>
      {lesson.attendance ? (
        <Button
          asChild
          className="h-12 bg-(--highlight) px-(--space-6) font-semibold text-(--on-highlight) hover:bg-(--active-bg) focus-visible:ring-(--on-primary)"
        >
          <Link href={attendanceHref(lesson)}>
            {lesson.attendance === "submitted" ? t("home.viewAttendance") : t("home.takeAttendance")}
          </Link>
        </Button>
      ) : (
        <Button asChild variant="secondary" className="h-12 px-(--space-6)">
          <Link href={`/faculty/timetable?date=${lesson.date}`}>{t("home.openTimetable")}</Link>
        </Button>
      )}
    </section>
  );
}

/** Everyday tasks as large buttons. Each says what is waiting, so no separate counters are needed. */
function Tasks({ data }: { data: Dashboard }) {
  const { t, number, range } = useFacultyFormat();
  const { counts, leave, marks_to_enter: papers } = data;
  const homework = counts.pending_grading;
  const marksLeft = papers.reduce((total, paper) => total + paper.left, 0);
  const tasks = [
    {
      href: "/faculty/attendance",
      icon: CalendarCheck,
      label: t("home.tasks.attendance"),
      note:
        counts.registers_total > 0 &&
        t("home.attendanceDone", { done: number(counts.registers_done), total: number(counts.registers_total) }),
      waiting: counts.registers_done < counts.registers_total,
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
    {
      href: "/faculty/timetable",
      icon: CalendarClock,
      label: t("home.tasks.timetable"),
      note: t("home.classesLeft", { count: number(counts.upcoming_classes) }),
    },
    { href: "/faculty/messages", icon: MessageSquare, label: t("home.tasks.messages") },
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
