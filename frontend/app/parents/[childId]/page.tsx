import { BookOpen, CalendarCheck, ClipboardCheck, Wallet } from "lucide-react";
import type { ReactNode } from "react";

import { ToneBadge } from "@/components/StatusBadge";

import { AttendanceMinimum } from "../_components/AttendanceMinimum";
import { Card, StatCard } from "../_components/Card";
import { AttendanceBadge } from "../_components/StatusBadge";
import { TextLink } from "../_components/TextLink";
import { getDashboard } from "../_lib/data";
import { getText, useText } from "../_lib/format";
import type { DashboardData } from "../_lib/types";

export default async function ParentDashboardPage({ params }: PageProps<"/parents/[childId]">) {
  const { childId } = await params;
  const data = await getDashboard(childId);
  const { t, formatLongDate } = await getText();

  return (
    <div className="flex flex-col gap-(--space-6)">
      <div>
        <h1 className="text-(length:--font-size-page) font-semibold">{t("dashboard.title")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{formatLongDate(data.today)}</p>
      </div>
      <Stats data={data} />
      <div className="grid gap-(--space-4) @2xl:grid-cols-2 @5xl:grid-cols-3">
        <TimetableCard lessons={data.lessons} />
        <HomeworkCard homework={data.homework} today={data.today} />
        <ExamsCard exams={data.exams} />
        <NoticesCard notices={data.notices} />
        <ResultsCard result={data.latestResult} />
        <DetailsCard child={data.child} />
      </div>
    </div>
  );
}

function Stats({ data }: { data: DashboardData }) {
  const { t, formatDate, formatMoney } = useText();
  const { attendance, attendanceThisMonth, attendanceToday, homework, exams, fees, today } = data;
  const formatRate = (rate: number | null) =>
    rate === null ? t("dashboard.attendance.noRate") : t("dashboard.attendance.rate", { rate });
  const overdueHomework = homework.filter((item) => item.dueDate < today).length;

  return (
    <div className="grid gap-(--space-4) @md:grid-cols-2 @4xl:grid-cols-4">
      <StatCard
        icon={CalendarCheck}
        title={t("dashboard.attendance.title")}
        value={formatRate(attendance.rate)}
      >
        <p>
          {t("dashboard.attendance.caption", { attended: attendance.attended, total: attendance.total })}
        </p>
        <AttendanceMinimum year={attendance} />
        <p>{t("dashboard.attendance.month", { rate: formatRate(attendanceThisMonth.rate) })}</p>
        <p className="mt-(--space-1) flex items-center gap-(--space-2)">
          {t("dashboard.attendance.today")}
          {attendanceToday ? (
            <AttendanceBadge status={attendanceToday} />
          ) : (
            <ToneBadge tone="neutral">{t("dashboard.attendance.notRecorded")}</ToneBadge>
          )}
        </p>
        <TextLink href={`/parents/${data.child.id}/attendance`} className="mt-(--space-2)">
          {t("dashboard.attendance.view")}
        </TextLink>
      </StatCard>

      <StatCard icon={BookOpen} title={t("dashboard.homework.title")} value={String(homework.length)}>
        {overdueHomework > 0 ? (
          <ToneBadge tone="error">
            {t("dashboard.homework.overdueCount", { count: overdueHomework })}
          </ToneBadge>
        ) : homework.length > 0 ? (
          t("dashboard.homework.next", { date: formatDate(homework[0].dueDate) })
        ) : (
          t("dashboard.homework.empty")
        )}
      </StatCard>

      <StatCard icon={ClipboardCheck} title={t("dashboard.exams.title")} value={String(exams.length)}>
        {exams.length > 0
          ? t("dashboard.exams.next", { date: formatDate(exams[0].date) })
          : t("dashboard.exams.empty")}
      </StatCard>

      <StatCard icon={Wallet} title={t("dashboard.fees.title")} value={formatMoney(fees.balance)}>
        {fees.overdue > 0 ? (
          <ToneBadge tone="error">
            {t("dashboard.fees.overdue", { amount: formatMoney(fees.overdue) })}
          </ToneBadge>
        ) : fees.nextDueDate ? (
          t("dashboard.fees.nextDue", { date: formatDate(fees.nextDueDate) })
        ) : (
          t("dashboard.fees.clear")
        )}
        <div>
          <TextLink href={`/parents/${data.child.id}/fees`} className="mt-(--space-2)">
            {t("dashboard.fees.view")}
          </TextLink>
        </div>
      </StatCard>
    </div>
  );
}

function TimetableCard({ lessons }: { lessons: DashboardData["lessons"] }) {
  const { t } = useText();

  return (
    <Card title={t("dashboard.timetable.title")}>
      <Rows empty={t("dashboard.timetable.empty")}>
        {lessons.map((lesson) => (
          <li key={lesson.startTime} className="flex gap-(--space-4) py-(--space-2)">
            <time className="w-10 shrink-0 text-muted-foreground tabular-nums">{lesson.startTime}</time>
            <TitleAndDetail
              title={lesson.subject}
              detail={t("dashboard.timetable.detail", { teacher: lesson.teacher, room: lesson.room })}
            />
          </li>
        ))}
      </Rows>
    </Card>
  );
}

function HomeworkCard({ homework, today }: { homework: DashboardData["homework"]; today: string }) {
  const { t, formatDate } = useText();

  return (
    <Card title={t("dashboard.homework.listTitle")}>
      <Rows empty={t("dashboard.homework.empty")}>
        {homework.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-(--space-3) py-(--space-2)">
            <div className="min-w-0">
              <TitleAndDetail title={item.title} detail={item.subject} />
              <Caption>{t("dashboard.homework.due", { date: formatDate(item.dueDate) })}</Caption>
            </div>
            {item.dueDate < today && (
              <ToneBadge tone="error">{t("dashboard.homework.overdue")}</ToneBadge>
            )}
          </li>
        ))}
      </Rows>
    </Card>
  );
}

function ExamsCard({ exams }: { exams: DashboardData["exams"] }) {
  const { t, formatDate } = useText();

  return (
    <Card title={t("dashboard.exams.title")}>
      <Rows empty={t("dashboard.exams.empty")}>
        {exams.map((exam) => (
          <li key={exam.id} className="py-(--space-2)">
            <TitleAndDetail title={exam.subject} detail={exam.name} />
            <Caption>
              {t("dashboard.exams.when", { date: formatDate(exam.date), time: exam.startTime })} · {exam.room}
            </Caption>
          </li>
        ))}
      </Rows>
    </Card>
  );
}

function NoticesCard({ notices }: { notices: DashboardData["notices"] }) {
  const { t, formatDate } = useText();

  return (
    <Card title={t("dashboard.notices.title")}>
      <Rows empty={t("dashboard.notices.empty")}>
        {notices.map((notice) => (
          <li key={notice.id} className="py-(--space-2)">
            <TitleAndDetail title={notice.title} detail={notice.body} />
            <Caption>{formatDate(notice.date)}</Caption>
          </li>
        ))}
      </Rows>
    </Card>
  );
}

function ResultsCard({ result }: { result: DashboardData["latestResult"] }) {
  const { t } = useText();

  return (
    <Card title={t("dashboard.results.title")}>
      {result && <p className="text-muted-foreground">{result.examName}</p>}
      <Rows empty={t("dashboard.results.empty")}>
        {(result?.subjects ?? []).map((item) => (
          <li key={item.subject} className="flex items-center justify-between gap-(--space-3) py-(--space-2)">
            <span className="font-medium">{item.subject}</span>
            <span className="flex shrink-0 items-center gap-(--space-3) tabular-nums">
              {t("dashboard.results.marks", { marks: item.marks, outOf: item.outOf })}
              <ToneBadge tone="neutral">{t("dashboard.results.grade", { grade: item.grade })}</ToneBadge>
            </span>
          </li>
        ))}
      </Rows>
    </Card>
  );
}

function DetailsCard({ child }: { child: DashboardData["child"] }) {
  const { t } = useText();
  const details = [
    ["studentId", child.studentId],
    ["grade", child.grade],
    ["section", child.section],
    ["rollNumber", child.rollNumber],
    ["classTeacher", child.classTeacher],
    ["academicYear", child.academicYear],
  ] as const;

  return (
    <Card title={t("dashboard.details.title")}>
      <dl className="divide-y">
        {details.map(([key, value]) => (
          <div key={key} className="flex justify-between gap-(--space-3) py-(--space-2)">
            <dt className="text-muted-foreground">{t(`dashboard.details.${key}`)}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** A divided list, or the `empty` message when there are no rows. */
function Rows({ empty, children }: { empty: string; children: ReactNode[] }) {
  return children.length > 0 ? (
    <ul className="divide-y">{children}</ul>
  ) : (
    <p className="text-muted-foreground">{empty}</p>
  );
}

function TitleAndDetail({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="min-w-0">
      <p className="font-medium">{title}</p>
      <p className="text-muted-foreground">{detail}</p>
    </div>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <p className="text-(length:--font-size-caption) text-muted-foreground">{children}</p>;
}
