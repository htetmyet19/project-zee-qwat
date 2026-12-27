"use client";

import { Suspense } from "react";

import { Label } from "@/components/ui/label";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useUrlValues } from "@/app/faculty/_lib/hooks/use-url-values";
import { ATTENDANCE_STATUSES } from "@/app/faculty/_lib/attendance";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { ClassRef, StudentProgress, StudentRef } from "@/app/faculty/_lib/types";

import { RequestDialog, RequestRow } from "../_components/dialogs";
import { FacultyForm } from "../_components/FacultyForm";
import { Card, EmptyState, Loading, PageHeader, QueryState, Row, Rows, Select, ToneBadge, Written } from "../_components/ui";

type Section = ClassRef & { students: StudentRef[] };

export default function ProgressPage() {
  // Reading the address needs a Suspense boundary.
  return (
    <Suspense fallback={<Loading />}>
      <ProgressContent />
    </Suspense>
  );
}

function ProgressContent() {
  const { t, className, name } = useFacultyFormat();
  const [url, setUrl] = useUrlValues();
  const student = url("student");
  const query = useFacultyQuery<Section[]>("students/");
  return (
    <>
      <PageHeader title={t("progress.title")} />
      <QueryState query={query}>
        {(sections) =>
          sections.length === 0 ? (
            <Card>
              <EmptyState title={t("classes.none")} />
            </Card>
          ) : (
            <div className="flex flex-col gap-(--space-6)">
              <div className="flex max-w-md flex-col gap-(--space-2)">
                <Label htmlFor="student">{t("format.student")}</Label>
                <Select id="student" value={student} onChange={(event) => setUrl({ student: event.target.value })}>
                  <option value="">{t("progress.choose")}</option>
                  {sections.map((section) => (
                    <optgroup key={section.id} label={className(section)}>
                      {section.students.map((item) => (
                        <option key={item.id} value={item.id}>
                          {name(item.name)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </div>
              {student && <Progress key={student} id={student} />}
            </div>
          )
        }
      </QueryState>
    </>
  );
}

function Progress({ id }: { id: string }) {
  const { t, className, name, number, dateTime } = useFacultyFormat();
  const query = useFacultyQuery<StudentProgress>(`students/${encodeURIComponent(id)}/`);
  const remark = useSend();
  return (
    <QueryState query={query}>
      {(student) => (
        <>
          <h2 className="text-(length:--font-size-section) font-semibold">
            {name(student.name)}
            <span className="block text-(length:--font-size-body) font-normal text-muted-foreground">
              {className(student.class)} · {student.code}
            </span>
          </h2>
          <div className="grid gap-(--space-6) lg:grid-cols-2">
            <Card title={t("progress.attendance")}>
              <dl className="grid grid-cols-2 gap-(--space-3) sm:grid-cols-4">
                {ATTENDANCE_STATUSES.map((status) => (
                  <div key={status}>
                    <dt className="text-muted-foreground">{t(`status.${status}`)}</dt>
                    <dd className="text-(length:--font-size-page) font-semibold">
                      {number(student.attendance[status])}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
            <Card title={t("progress.marks")}>
              {student.marks.length === 0 ? (
                <EmptyState title={t("progress.noMarks")} />
              ) : (
                <Rows>
                  {student.marks.map((row) => (
                    <Row key={row.id}>
                      <span className="min-w-0">
                        <span className="font-semibold">{name(row.subject.name)}</span>
                        <span className="block text-muted-foreground">{name(row.exam)}</span>
                      </span>
                      <span className="flex items-center gap-(--space-2)">
                        {row.absent
                          ? t("status.absent")
                          : t("format.outOf", { value: number(row.mark ?? ""), max: number(row.max_mark) })}
                        {!row.published && <ToneBadge tone="neutral">{t("progress.notPublished")}</ToneBadge>}
                      </span>
                    </Row>
                  ))}
                </Rows>
              )}
            </Card>
            <Card title={t("progress.assignments")}>
              {student.assignments.length === 0 ? (
                <EmptyState title={t("progress.noAssignments")} />
              ) : (
                <Rows>
                  {student.assignments.map((row) => (
                    <Row key={row.id}>
                      <span className="min-w-0">
                        <span className="font-semibold">{row.title}</span>
                        <span className="block text-muted-foreground">{name(row.subject.name)}</span>
                      </span>
                      {t("format.outOf", { value: number(row.points), max: number(row.max_points) })}
                    </Row>
                  ))}
                </Rows>
              )}
            </Card>
            <Card title={t("progress.remarks")}>
              {student.remarks.length > 0 && (
                <Rows className="mb-(--space-4)">
                  {student.remarks.map((row) => (
                    <Row key={row.id}>
                      <div>
                        <Written>{row.text}</Written>
                        <p className="text-(length:--font-size-caption) text-muted-foreground">
                          {name(row.author)} · {dateTime(row.created_at)}
                        </p>
                      </div>
                    </Row>
                  ))}
                </Rows>
              )}
              <FacultyForm
                fields={[{ name: "text", label: t("progress.newRemark"), type: "textarea", maxLength: 2000 }]}
                defaults={{ text: "" }}
                submitLabel={t("progress.saveRemark")}
                successText={t("progress.remarkSaved")}
                onSubmit={(body) => remark.mutateAsync({ method: "POST", path: `students/${id}/remarks/`, body })}
              />
            </Card>
          </div>
          <Card
            title={t("progress.referrals")}
            action={
              <RequestDialog
                kind="student_referral"
                values={{ student_id: id }}
                fields={[
                  {
                    name: "category",
                    label: t("progress.category"),
                    type: "select",
                    options: ["academic", "attendance", "wellbeing"].map((value) => ({
                      value,
                      label: t(`progress.categories.${value}`),
                    })),
                  },
                ]}
                trigger={t("progress.refer")}
                title={t("progress.referFor", { name: name(student.name) })}
                description={t("progress.referHint")}
              />
            }
          >
            {student.referrals.length === 0 ? (
              <EmptyState title={t("requests.none")} />
            ) : (
              <Rows>
                {student.referrals.map((item) => (
                  <RequestRow key={item.id} item={item}>
                    <p className="font-medium">{t(`progress.categories.${item.payload.category}`)}</p>
                  </RequestRow>
                ))}
              </Rows>
            )}
          </Card>
        </>
      )}
    </QueryState>
  );
}
