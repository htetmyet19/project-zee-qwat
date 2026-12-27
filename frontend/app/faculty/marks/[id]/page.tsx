"use client";

import Link from "next/link";
import { use } from "react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { MarkSheetPage } from "@/app/faculty/_lib/types";

import { Card, Message, PageHeader, QueryState, Status } from "../../_components/ui";
import { EnterMarks } from "./EnterMarks";
import { LockedMarks } from "./LockedMarks";

export default function MarkSheet({ params }: PageProps<"/faculty/marks/[id]">) {
  const { id } = use(params);
  const { t, className, name, number } = useFacultyFormat();
  const query = useFacultyQuery<MarkSheetPage>(`marks/${encodeURIComponent(id)}/`);
  return (
    <>
      <Link
        href="/faculty/marks"
        className="mb-(--space-3) inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
      >
        {t("marks.back")}
      </Link>
      <QueryState query={query}>
        {(sheet) => (
          <>
            <PageHeader
              title={t("format.classSubject", {
                class: className(sheet.paper.class),
                subject: name(sheet.paper.subject.name),
              })}
              hint={[
                name(sheet.paper.exam),
                t("marks.rules", { max: number(sheet.paper.max_mark), pass: number(sheet.paper.pass_mark) }),
                t(sheet.paper.decimal_places ? "marks.decimals" : "marks.wholeNumbers"),
              ].join(" · ")}
              action={<Status value={sheet.status} />}
            />
            <div className="flex flex-col gap-(--space-6)">
              {sheet.status === "returned" && (
                <Message tone="warning">
                  {t("marks.returned")} {sheet.review_note}
                </Message>
              )}
              <Card>
                {!sheet.open ? (
                  <p>{t("errors.exam_not_held_yet")}</p>
                ) : sheet.locked ? (
                  <LockedMarks sheet={sheet} />
                ) : (
                  <EnterMarks sheet={sheet} />
                )}
              </Card>
            </div>
          </>
        )}
      </QueryState>
    </>
  );
}
