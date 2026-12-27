"use client";

import Link from "next/link";
import { use, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { readError } from "@/app/faculty/_lib/errors";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { AssignmentDetail, Submission } from "@/app/faculty/_lib/types";

import { ConfirmDialog, FormDialog } from "../../_components/dialogs";
import { FacultyForm } from "../../_components/FacultyForm";
import {
  Card,
  EmptyState,
  FileLink,
  Message,
  PageHeader,
  QueryState,
  Row,
  Rows,
  Status,
  ToneBadge,
  Written,
} from "../../_components/ui";
import { AssignmentForm } from "../AssignmentForm";

export default function AssignmentPage({ params }: PageProps<"/faculty/assignments/[id]">) {
  const { id } = use(params);
  const { t, className, name, dateTime, number } = useFacultyFormat();
  const query = useFacultyQuery<AssignmentDetail>(`assignments/${encodeURIComponent(id)}/`);
  return (
    <>
      <Link
        href="/faculty/assignments"
        className="mb-(--space-3) inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
      >
        {t("assignments.back")}
      </Link>
      <QueryState query={query}>
        {(item) => (
          <>
            <PageHeader
              title={item.title}
              hint={t("format.classSubject", { class: className(item.class), subject: name(item.subject.name) })}
              action={<Status value={item.status} />}
            />
            <div className="flex flex-col gap-(--space-6)">
              <Card title={t("assignments.instructions")}>
                <div className="flex flex-col items-start gap-(--space-3)">
                  <Written>{item.instructions}</Written>
                  {item.attachment && <FileLink file={item.attachment} />}
                  <p className="text-muted-foreground">
                    {t("assignments.dueBy", { time: dateTime(item.due_at) })} ·{" "}
                    {t("assignments.outOf", { max: number(item.max_points) })}
                  </p>
                  {item.status === "draft" && <DraftActions item={item} />}
                </div>
              </Card>
              {item.status === "published" && <Submissions item={item} />}
            </div>
          </>
        )}
      </QueryState>
    </>
  );
}

function DraftActions({ item }: { item: AssignmentDetail }) {
  const { t, className, errorText, error: errorMessage, number } = useFacultyFormat();
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const publish = useSend();
  const field = Object.values(readError(publish.error).fields)[0];
  return (
    <div className="flex flex-col gap-(--space-3)">
      {publish.isError && <Message tone="error">{field ? errorText(field) : errorMessage(publish.error)}</Message>}
      <div className="flex flex-wrap gap-(--space-3)">
        <Button
          ref={opener}
          onClick={() => setConfirming(true)}
          className="h-11 px-(--space-4) md:h-(--button-height)"
        >
          {t("actions.publish")}
        </Button>
        <FormDialog trigger={t("actions.edit")} title={t("assignments.edit")}>
          {(close) => <AssignmentForm assignment={item} onDone={close} />}
        </FormDialog>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t("assignments.publishTitle")}
        description={t("assignments.publishText", {
          class: className(item.class),
          count: number(item.students.length),
        })}
        confirm={t("actions.publish")}
        pending={publish.isPending}
        onConfirm={() =>
          publish.mutate(
            { method: "POST", path: `assignments/${item.id}/publish/` },
            { onSettled: () => setConfirming(false) },
          )
        }
        onClose={() => setConfirming(false)}
        returnFocusTo={opener}
      />
    </div>
  );
}

function Submissions({ item }: { item: AssignmentDetail }) {
  const { t, name } = useFacultyFormat();
  return (
    <Card title={t("assignments.submissions")}>
      {item.students.length === 0 ? (
        <EmptyState title={t("attendance.noStudents")} />
      ) : (
        <Rows>
          {item.students.map((student) => (
            <Row key={student.id} className="items-start">
              {student.submission ? (
                <SubmissionRow studentName={name(student.name)} submission={student.submission} max={item.max_points} />
              ) : (
                <>
                  <span className="font-semibold">{name(student.name)}</span>
                  <ToneBadge tone="neutral">{t("assignments.notHandedIn")}</ToneBadge>
                </>
              )}
            </Row>
          ))}
        </Rows>
      )}
    </Card>
  );
}

function SubmissionRow({ studentName, submission, max }: { studentName: string; submission: Submission; max: number }) {
  const { t, dateTime, number } = useFacultyFormat();
  const grade = useSend();
  const returned = submission.status === "returned";
  return (
    <>
      <div className="min-w-0 flex-1 basis-60">
        <h3 className="font-semibold">{studentName}</h3>
        {submission.text && <Written>{submission.text}</Written>}
        {submission.file && <FileLink file={submission.file} />}
        <p className="text-(length:--font-size-caption) text-muted-foreground">
          {t("assignments.handedIn", { time: dateTime(submission.submitted_at) })}
        </p>
        {submission.points !== null && (
          <p className="mt-(--space-2) font-semibold">
            {t("format.outOf", { value: number(submission.points), max: number(max) })}
          </p>
        )}
        {submission.feedback && <Written>{submission.feedback}</Written>}
      </div>
      <div className="flex flex-wrap items-center gap-(--space-2)">
        {submission.late && <ToneBadge tone="warning">{t("assignments.late")}</ToneBadge>}
        <ToneBadge tone={returned ? "success" : "warning"}>
          {returned ? t("assignments.returned") : t("assignments.waiting")}
        </ToneBadge>
        <FormDialog
          trigger={returned ? t("assignments.changeGrade") : t("assignments.grade")}
          title={t("assignments.gradeFor", { name: studentName })}
        >
          {(close) => (
            <FacultyForm
              fields={[
                {
                  name: "points",
                  label: t("assignments.points", { max: number(max) }),
                  type: "number",
                  max,
                  hint: t("form.digitsHint"),
                },
                {
                  name: "feedback",
                  label: t("assignments.feedback"),
                  type: "textarea",
                  maxLength: 3000,
                  required: false,
                },
              ]}
              defaults={{
                points: submission.points === null ? "" : String(submission.points),
                feedback: submission.feedback,
              }}
              submitLabel={t("assignments.return")}
              second={returned ? undefined : { label: t("actions.saveDraft"), action: "save" }}
              onSubmit={(payload, action) =>
                grade.mutateAsync({
                  method: "PUT",
                  path: `submissions/${submission.id}/grade/`,
                  body: { ...payload, return: action === "submit" },
                })
              }
              onDone={close}
            />
          )}
        </FormDialog>
      </div>
    </>
  );
}
