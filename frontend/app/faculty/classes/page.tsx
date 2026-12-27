"use client";

import Link from "next/link";
import { useState } from "react";

import { Label } from "@/components/ui/label";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { AssignedClass, Classes } from "@/app/faculty/_lib/types";

import { useClassSubjectField } from "../_components/ClassSubject";
import { RequestDialog, RequestHistory } from "../_components/dialogs";
import { Card, Disclosure, EmptyState, PageHeader, QueryState, Row, Rows, Select, ToneBadge } from "../_components/ui";

export default function ClassesPage() {
  const { t, name, number } = useFacultyFormat();
  const [year, setYear] = useState("");
  const query = useFacultyQuery<Classes>(`classes/${year ? `?year_id=${year}` : ""}`);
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
              <div className="flex w-full max-w-xs flex-col gap-(--space-2)">
                <Label htmlFor="year">{t("classes.year")}</Label>
                <Select id="year" value={data.year_id ?? ""} onChange={(event) => setYear(event.target.value)}>
                  {data.year_id === null && <option value="">{t("classes.noYear")}</option>}
                  {data.years.map((item) => {
                    const label = number(name(item.name));
                    return (
                      <option key={item.id} value={item.id}>
                        {item.current ? t("classes.currentYear", { name: label }) : label}
                      </option>
                    );
                  })}
                </Select>
              </div>
              {data.classes.length === 0 ? (
                <Card>
                  <EmptyState title={t("classes.none")} />
                </Card>
              ) : (
                data.classes.map((item) => (
                  <Card
                    key={item.id}
                    title={name(item.name)}
                    action={item.class_teacher && <ToneBadge tone="info">{t("classes.classTeacher")}</ToneBadge>}
                  >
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
          describe={(item) => item.payload.class && <p className="font-medium">{name(item.payload.class)}</p>}
        />
      </div>
    </>
  );
}

function ClassDetails({ item }: { item: AssignedClass }) {
  const { t, name, number, room } = useFacultyFormat();
  return (
    <div className="flex flex-col gap-(--space-4)">
      <ul className="flex flex-wrap gap-x-(--space-6) gap-y-(--space-1)">
        {item.room && <li>{room(item.room)}</li>}
        {item.subjects.map((subject) => (
          <li key={subject.id}>{name(subject.name)}</li>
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
