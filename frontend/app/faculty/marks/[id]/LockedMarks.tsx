"use client";

import { useState } from "react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { readError } from "@/app/faculty/_lib/errors";
import { checkRows, gradeFor, type MarkRow } from "@/app/faculty/_lib/marks";
import { useSend } from "@/app/faculty/_lib/api";
import type { MarkSheetPage, MarkValue } from "@/app/faculty/_lib/types";

import { FormDialog } from "../../_components/dialogs";
import { FacultyForm } from "../../_components/FacultyForm";
import { Message, Row, Rows, Status, StatusBadge, Written } from "../../_components/ui";
import { MarkField } from "./MarkField";

export function LockedMarks({ sheet }: { sheet: MarkSheetPage }) {
  const { t, name, number, dateTime } = useFacultyFormat();
  const show = (value: MarkValue) => (value.absent ? t("status.absent") : number(value.mark ?? ""));
  const pending = sheet.corrections.some((item) => item.status === "pending");
  return (
    <div className="flex flex-col gap-(--space-4)">
      <Message tone={sheet.status === "submitted" ? "info" : "success"}>{t(`marks.locked.${sheet.status}`)}</Message>
      <Rows>
        {sheet.students.map((student) => (
          <Row key={student.id}>
            <span className="font-semibold">{name(student.name)}</span>
            {student.absent ? (
              <StatusBadge tone="error">{t("status.absent")}</StatusBadge>
            ) : (
              <span className="tabular-nums">
                {t("format.outOf", { value: number(student.mark ?? ""), max: number(sheet.paper.max_mark) })}{" "}
                <b>{gradeFor(student.mark ?? 0, sheet.paper)}</b>
              </span>
            )}
          </Row>
        ))}
      </Rows>
      {pending ? (
        <Message tone="info">{t("marks.correctionPending")}</Message>
      ) : (
        <div>
          <FormDialog
            trigger={t("marks.requestCorrection")}
            title={t("marks.requestCorrection")}
            description={t("marks.correctionHint")}
          >
            {(close) => <CorrectionForm sheet={sheet} onDone={close} />}
          </FormDialog>
        </div>
      )}
      {sheet.corrections.length > 0 && (
        <section>
          <h3 className="font-semibold">{t("requests.corrections")}</h3>
          <Rows>
            {sheet.corrections.map((item) => (
              <Row key={item.id} className="items-start">
                <div className="min-w-0 flex-1 basis-60">
                  {item.changes.map((change) => {
                    const student = sheet.students.find((row) => row.id === change.student_id);
                    return (
                      <p key={change.student_id} className="font-medium">
                        {t("requests.change", {
                          name: student ? name(student.name) : "",
                          from: show(change.from),
                          to: show(change.to),
                        })}
                      </p>
                    );
                  })}
                  <Written>{item.reason}</Written>
                  {item.decision_note && (
                    <p>
                      <span className="font-medium">{t("requests.adminNote")}</span> {item.decision_note}
                    </p>
                  )}
                  <p className="text-(length:--font-size-caption) text-muted-foreground">{dateTime(item.created_at)}</p>
                </div>
                <Status value={item.status} />
              </Row>
            ))}
          </Rows>
        </section>
      )}
    </div>
  );
}

function CorrectionForm({ sheet, onDone }: { sheet: MarkSheetPage; onDone: () => void }) {
  const { t } = useFacultyFormat();
  const saved = sheet.students.map((student): MarkRow => ({
    id: student.id,
    mark: student.mark === null ? "" : String(student.mark),
    absent: student.absent,
  }));
  const [rows, setRows] = useState(saved);
  const [checked, setChecked] = useState(false);
  const request = useSend();
  const errors: Record<string, string> = checked
    ? { ...readError(request.error).fields, ...checkRows(rows, sheet.paper, true) }
    : {};
  return (
    <FacultyForm
      fields={[{ name: "reason", label: t("requests.reason"), type: "textarea", maxLength: 1000 }]}
      submitLabel={t("requests.send")}
      onSubmit={({ reason }) => {
        setChecked(true);
        return request.mutateAsync({
          method: "POST",
          path: `marks/${sheet.paper.id}/corrections/`,
          body: {
            reason,
            changes: rows
              .filter((row, index) => row.mark !== saved[index].mark || row.absent !== saved[index].absent)
              .map((row) => ({ student_id: row.id, mark: row.absent ? null : row.mark, absent: row.absent })),
          },
        });
      }}
      onDone={onDone}
    >
      <ul className="divide-y">
        {sheet.students.map((student, index) => (
          <MarkField
            key={student.id}
            student={student}
            row={rows[index]}
            max={sheet.paper.max_mark}
            error={errors[student.id]}
            onChange={(next) => setRows(rows.map((row) => (row.id === next.id ? next : row)))}
          />
        ))}
      </ul>
    </FacultyForm>
  );
}
