"use client";

import { useTranslations } from "next-intl";

import { Card, PageHeader, QueryView, RequestLink, Row, Rows, SampleNotice, StatusBadge, useDisplay } from "../_components/ui";
import { todayInYangon } from "../_lib/dates";
import {
  DISTINCTION_MARK,
  FULL_MARK,
  HIGHER_DISTINCTION_MARK,
  outcomeOf,
  PASS_MARK,
  summarizeMarks,
} from "../_lib/school-rules";
import { useExams, useResults } from "../_lib/services";
import { upcomingExams } from "../_lib/summaries";
import type { ExamResult, SubjectMark } from "../_lib/types";

export default function ExamsPage() {
  const t = useTranslations("students.exams");
  const tSubject = useTranslations("students.subjects");
  const show = useDisplay();
  const exams = useExams();
  const results = useResults();
  const today = todayInYangon();

  return (
    <>
      <PageHeader page="exams" />
      <SampleNotice />
      <Card title={t("next")}>
        <QueryView query={exams} isEmpty={(all) => upcomingExams(all, today).length === 0} empty={t("none")}>
          {(all) =>
            upcomingExams(all, today).map((exam) => (
              <div key={exam.id} className="not-first:mt-(--space-6)">
                <h3 className="mb-(--space-3) font-medium text-muted-foreground">{show.text(exam.name)}</h3>
                <Rows>
                  {exam.papers.map((paper) => (
                    <Row
                      key={paper.subject}
                      title={tSubject(paper.subject)}
                      detail={show.date(paper.date)}
                      trailing={show.digits(`${paper.starts_at} · ${show.text(paper.room)}`)}
                    />
                  ))}
                </Rows>
              </div>
            ))
          }
        </QueryView>
      </Card>
      <h2 className="text-(length:--font-size-section) font-semibold">{t("results")}</h2>
      <QueryView query={results} isEmpty={(all) => all.length === 0} empty={t("noResults")}>
        {(all) => all.map((result) => <ResultCard key={result.id} result={result} />)}
      </QueryView>
      <p className="text-muted-foreground">
        {t("rules", {
          full: show.digits(FULL_MARK),
          pass: show.digits(PASS_MARK),
          higher: show.digits(HIGHER_DISTINCTION_MARK),
          distinction: show.digits(DISTINCTION_MARK),
        })}
      </p>
      <RequestLink type="result_query" label={t("query")} />
    </>
  );
}

function ResultCard({ result }: { result: ExamResult }) {
  const t = useTranslations("students.exams");
  const show = useDisplay();
  return (
    <Card title={show.text(result.name)}>
      {result.published ? <Marks marks={result.marks} /> : <p className="text-muted-foreground">{t("notPublished")}</p>}
    </Card>
  );
}

function Marks({ marks }: { marks: SubjectMark[] }) {
  const t = useTranslations("students.exams");
  const tSubject = useTranslations("students.subjects");
  const show = useDisplay();
  const { total, fullTotal, below, distinctions } = summarizeMarks(marks);
  return (
    <>
      <p className={`font-semibold ${below > 0 ? "text-(--error)" : "text-(--success)"}`}>
        {below > 0 ? show.digits(t("belowCount", { count: below })) : t("passedAll")}
      </p>
      <p className="mb-(--space-4) text-muted-foreground">
        {t("total", { total: show.digits(total), full: show.digits(fullTotal) })}
        {distinctions > 0 && ` · ${show.digits(t("distinctions", { count: distinctions }))}`}
      </p>
      <Rows>
        {marks.map((item) => (
          // One line per subject, also on the narrowest phone, like a paper report card.
          <li key={item.subject} className="flex items-center gap-(--space-3) py-(--space-3) last:pb-0">
            <span className="min-w-0 flex-1 font-medium">{tSubject(item.subject)}</span>
            <span className="text-(length:--font-size-section) font-semibold tabular-nums">{show.digits(item.mark)}</span>
            <span className="flex w-32 shrink-0 justify-end">
              <StatusBadge status={outcomeOf(item)} />
            </span>
          </li>
        ))}
      </Rows>
    </>
  );
}
