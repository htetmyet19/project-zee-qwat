"use client";

import Link from "next/link";
import { useState } from "react";

import { Label } from "@/components/ui/label";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { AssignedClass, Classes } from "@/app/faculty/_lib/types";

import { useClassSubjectField } from "../_components/ClassSubject";
import { RequestDialog, RequestHistory } from "../_components/dialogs";
import { Card, Disclosure, EmptyState, PageHeader, QueryState, Row, Rows, Select } from "../_components/ui";

export default function ClassesPage() {
  const { t, name, number, className } = useFacultyFormat();
  const [term, setTerm] = useState("");
  const query = useFacultyQuery<Classes>(`classes/${term ? `?term_id=${term}` : ""}`);
  const { classField } = useClassSubjectField();
  return (
    <>
      <PageHeader
        title={t("classes.title")}
        action={
          <RequestDialog
            kind="allocation_change"
            fields={[{ ...classField, required: false }]}
            trigger={t("classes.request")}
            title={t("classes.request")}
          />
        }
      />
      <div className="flex flex-col gap-(--space-6)">
        <QueryState query={query}>
          {(data) => (
            <>
              <div className="flex flex-wrap items-end justify-between gap-(--space-4)">
                <div className="flex w-full max-w-xs flex-col gap-(--space-2)">
                  <Label htmlFor="term">{t("classes.term")}</Label>
                  <Select id="term" value={data.term_id ?? ""} onChange={(event) => setTerm(event.target.value)}>
                    {data.term_id === null && <option value="">{t("classes.noTerm")}</option>}
                    {data.terms.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.current ? t("classes.currentTerm", { name: name(item.name) }) : name(item.name)}
                      </option>
                    ))}
                  </Select>
                </div>
                <p className="font-semibold">{t("classes.weekly", { count: number(data.weekly_periods) })}</p>
              </div>
              {data.classes.length === 0 ? (
                <Card>
                  <EmptyState>{t("classes.none")}</EmptyState>
                </Card>
              ) : (
                data.classes.map((item) => (
                  <Card key={item.id} title={className(item)}>
                    <ClassDetails item={item} />
                  </Card>
                ))
              )}
            </>
          )}
        </QueryState>
        <RequestHistory
          kind="allocation_change"
          title={t("classes.requests")}
          describe={(item) =>
            item.payload.grade && (
              <p className="font-medium">
                {className({ grade: Number(item.payload.grade), section: String(item.payload.section) })}
              </p>
            )
          }
        />
      </div>
    </>
  );
}

function ClassDetails({ item }: { item: AssignedClass }) {
  const { t, name, number } = useFacultyFormat();
  return (
    <div className="flex flex-col gap-(--space-4)">
      <ul className="flex flex-wrap gap-x-(--space-6) gap-y-(--space-1)">
        <li>{t("classes.room", { room: number(item.room) })}</li>
        {item.subjects.map((subject) => (
          <li key={subject.id}>
            {t("classes.subject", { subject: name(subject.name), count: number(subject.weekly_periods) })}
          </li>
        ))}
      </ul>
      {item.students === null ? (
        <p className="text-muted-foreground">{t("classes.rosterClosed")}</p>
      ) : (
        <Disclosure label={t("classes.students", { count: number(item.students.length) })}>
          <Rows>
            {item.students.map((student) => (
              <Row key={student.id}>
                <Link
                  href={`/faculty/progress?student=${student.id}`}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-0"
                >
                  {name(student.name)}
                </Link>
                <span className="text-muted-foreground">{student.code}</span>
              </Row>
            ))}
          </Rows>
        </Disclosure>
      )}
    </div>
  );
}
