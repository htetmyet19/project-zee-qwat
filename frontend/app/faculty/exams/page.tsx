"use client";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { Exams, TeacherContext } from "@/app/faculty/_lib/types";

import { FormDialog, RequestDialog, RequestHistory } from "../_components/dialogs";
import { FacultyForm } from "../_components/FacultyForm";
import {
  Card,
  Disclosure,
  EmptyState,
  FileLink,
  PageHeader,
  QueryState,
  Row,
  Rows,
  StatusBadge,
  Written,
} from "../_components/ui";

export default function ExamsPage() {
  const { t, name, className, date, number } = useFacultyFormat();
  const query = useFacultyQuery<Exams>("exams/");
  const today = useFacultyQuery<TeacherContext>("context/").data?.today ?? "";
  return (
    <>
      <PageHeader title={t("exams.title")} hint={t("exams.hint")} />
      <div className="flex flex-col gap-(--space-6)">
        <QueryState query={query}>
          {({ exams }) => {
            const coming = exams.filter((exam) => exam.papers.some((paper) => paper.date >= today));
            const past = exams.filter((exam) => !coming.includes(exam));
            return (
              <>
                {coming.length === 0 && (
                  <Card>
                    <EmptyState>{t("exams.none")}</EmptyState>
                  </Card>
                )}
                {coming.map((exam) => (
                  <ExamCard key={exam.id} exam={exam} />
                ))}
                {past.length > 0 && (
                  <Disclosure label={t("exams.past", { count: number(past.length) })}>
                    <div className="flex flex-col gap-(--space-6)">
                      {past.map((exam) => (
                        <ExamCard key={exam.id} exam={exam} />
                      ))}
                    </div>
                  </Disclosure>
                )}
              </>
            );
          }}
        </QueryState>
        <RequestHistory
          kind="exam_issue"
          title={t("exams.issues")}
          describe={(item) => {
            const paper = query.data?.exams.flatMap((exam) => exam.papers).find((row) => row.id === item.target_id);
            return (
              paper && (
                <p className="font-medium">
                  {t("format.classSubject", { class: className(paper.class), subject: name(paper.subject.name) })} ·{" "}
                  {date(paper.date)}
                </p>
              )
            );
          }}
        />
      </div>
    </>
  );
}

function ExamCard({ exam }: { exam: Exams["exams"][number] }) {
  const { name } = useFacultyFormat();
  return (
    <Card title={name(exam.name)}>
      {name(exam.instructions) && <Written>{name(exam.instructions)}</Written>}
      <Rows>
        {exam.papers.map((paper) => (
          <PaperRow key={paper.id} paper={paper} />
        ))}
      </Rows>
    </Card>
  );
}

function PaperRow({ paper }: { paper: Exams["exams"][number]["papers"][number] }) {
  const { t, name, className, date, time, number } = useFacultyFormat();
  const upload = useSend();
  return (
    <Row className="items-start">
      <div className="min-w-0 flex-1 basis-60">
        <h3 className="font-semibold">
          {t("format.classSubject", { class: className(paper.class), subject: name(paper.subject.name) })}
        </h3>
        <p className="text-muted-foreground">{date(paper.date)}</p>
        <p className="text-muted-foreground">
          {t("format.timeRoom", { from: time(paper.starts), to: time(paper.ends), room: number(paper.room) })}
        </p>
        {paper.duty && (
          <StatusBadge tone="warning">{t("exams.duty", { role: t(`exams.duties.${paper.duty}`) })}</StatusBadge>
        )}
        {paper.question_paper && (
          <p className="mt-(--space-2)">
            <span className="block text-muted-foreground">{t("exams.sentPaper")}</span>
            <FileLink file={paper.question_paper} />
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-(--space-2)">
        {paper.can_submit_question_paper && (
          <FormDialog
            trigger={t(paper.question_paper ? "exams.replacePaper" : "exams.sendPaper")}
            title={t("exams.sendPaper")}
            description={t("exams.paperHint")}
          >
            {(close) => (
              <FacultyForm
                fields={[{ name: "file_id", label: t("exams.paperFile"), type: "file" }]}
                submitLabel={t("actions.send")}
                onSubmit={(body) =>
                  upload.mutateAsync({ method: "POST", path: `exams/papers/${paper.id}/question-paper/`, body })
                }
                onDone={close}
              />
            )}
          </FormDialog>
        )}
        <RequestDialog
          kind="exam_issue"
          values={{ paper_id: paper.id }}
          trigger={t("exams.report")}
          title={t("exams.report")}
        />
      </div>
    </Row>
  );
}
