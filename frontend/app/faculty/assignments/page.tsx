"use client";

import Link from "next/link";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { Assignment } from "@/app/faculty/_lib/types";

import { FormDialog } from "../_components/dialogs";
import { Card, EmptyState, PageHeader, QueryState, Row, Rows, Status, StatusBadge } from "../_components/ui";
import { AssignmentForm } from "./AssignmentForm";

export default function AssignmentsPage() {
  const { t, className, name, dateTime, number } = useFacultyFormat();
  const query = useFacultyQuery<Assignment[]>("assignments/");
  return (
    <>
      <PageHeader
        title={t("assignments.title")}
        hint={t("assignments.hint")}
        action={
          <FormDialog
            trigger={t("assignments.new")}
            title={t("assignments.new")}
            description={t("assignments.draftHint")}
            variant="default"
          >
            {(close) => <AssignmentForm onDone={close} />}
          </FormDialog>
        }
      />
      <Card>
        <QueryState query={query}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState>{t("assignments.none")}</EmptyState>
            ) : (
              <Rows>
                {items.map((item) => (
                  <Row key={item.id}>
                    <div className="min-w-0 flex-1 basis-60">
                      <Link
                        href={`/faculty/assignments/${item.id}`}
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline md:min-h-0"
                      >
                        {item.title}
                      </Link>
                      <p className="text-muted-foreground">
                        {t("format.classSubject", { class: className(item.class), subject: name(item.subject.name) })}
                      </p>
                      <p className="text-muted-foreground">{t("assignments.dueBy", { time: dateTime(item.due_at) })}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-(--space-2)">
                      {item.status === "published" && (
                        <span>{t("assignments.received", { count: number(item.received) })}</span>
                      )}
                      {item.pending > 0 && (
                        <StatusBadge tone="warning">
                          {t("assignments.toCheck", { count: number(item.pending) })}
                        </StatusBadge>
                      )}
                      <Status value={item.status} />
                    </div>
                  </Row>
                ))}
              </Rows>
            )
          }
        </QueryState>
      </Card>
    </>
  );
}
