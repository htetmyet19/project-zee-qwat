"use client";

import Link from "next/link";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { PaperProgress } from "@/app/faculty/_lib/types";

import {
  Card,
  Disclosure,
  EmptyState,
  PageHeader,
  QueryState,
  Row,
  Rows,
  Status,
  StatusBadge,
} from "../_components/ui";

const TO_DO = ["not_started", "draft", "returned"];

export default function MarksPage() {
  const { t, number } = useFacultyFormat();
  const query = useFacultyQuery<PaperProgress[]>("marks/");
  return (
    <>
      <PageHeader title={t("marks.title")} hint={t("marks.hint")} />
      <QueryState query={query}>
        {(papers) => {
          const todo = papers.filter((paper) => paper.open && TO_DO.includes(paper.status));
          const others = papers.filter((paper) => !todo.includes(paper));
          return (
            <div className="flex flex-col gap-(--space-6)">
              <Card title={t("marks.choose")}>
                {todo.length === 0 ? <EmptyState>{t("marks.none")}</EmptyState> : <Papers papers={todo} />}
              </Card>
              {others.length > 0 && (
                <Card>
                  <Disclosure label={t("marks.others", { count: number(others.length) })}>
                    <Papers papers={others} />
                  </Disclosure>
                </Card>
              )}
            </div>
          );
        }}
      </QueryState>
    </>
  );
}

function Papers({ papers }: { papers: PaperProgress[] }) {
  const { t, className, name, date, number } = useFacultyFormat();
  return (
    <Rows>
      {papers.map((paper) => {
        const label = t("format.classSubject", { class: className(paper.class), subject: name(paper.subject.name) });
        return (
          <Row key={paper.id}>
            <div className="min-w-0 flex-1 basis-60">
              {paper.open ? (
                <Link
                  href={`/faculty/marks/${paper.id}`}
                  className="inline-flex min-h-11 items-center text-base font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {label}
                </Link>
              ) : (
                <span className="text-base font-semibold">{label}</span>
              )}
              <p className="text-muted-foreground">
                {name(paper.exam)} · {date(paper.date)}
              </p>
            </div>
            {!paper.open ? (
              <StatusBadge tone="neutral">{t("marks.notHeld")}</StatusBadge>
            ) : TO_DO.includes(paper.status) && paper.students > paper.entered ? (
              <StatusBadge tone="warning">
                {t("marks.left", { count: number(paper.students - paper.entered) })}
              </StatusBadge>
            ) : (
              <Status value={paper.status} />
            )}
          </Row>
        );
      })}
    </Rows>
  );
}
