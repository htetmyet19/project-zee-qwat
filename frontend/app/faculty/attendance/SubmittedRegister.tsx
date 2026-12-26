"use client";

import { useState } from "react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { ATTENDANCE_STATUSES, countMarks, type Marks } from "@/app/faculty/_lib/attendance";
import { useSend } from "@/app/faculty/_lib/api";
import type { RegisterPage } from "@/app/faculty/_lib/types";

import { FormDialog } from "../_components/dialogs";
import { FacultyForm } from "../_components/FacultyForm";
import { Message, Row, Rows, Status, Written } from "../_components/ui";
import { StatusPicker } from "./StatusPicker";

export function SubmittedRegister({
  page,
  register,
}: {
  page: RegisterPage;
  register: NonNullable<RegisterPage["register"]>;
}) {
  const { t, name, number, dateTime } = useFacultyFormat();
  const counts = countMarks(
    register.entries,
    page.students.map((student) => student.id),
  );
  const pending = register.corrections.some((item) => item.status === "pending");
  const studentName = (id: string) => {
    const student = page.students.find((item) => item.id === id);
    return student ? name(student.name) : "";
  };

  return (
    <div className="flex flex-col gap-(--space-4)">
      <Message tone="success">
        {t("attendance.submittedBy", { name: name(register.submitted_by), time: dateTime(register.submitted_at) })}
      </Message>
      <p className="flex flex-wrap gap-x-(--space-4)">
        {ATTENDANCE_STATUSES.map((status) => (
          <span key={status}>
            {t(`status.${status}`)} <b>{number(counts[status])}</b>
          </span>
        ))}
      </p>
      <Rows>
        {page.students.map((student) => (
          <Row key={student.id}>
            <span className="font-semibold">{name(student.name)}</span>
            <Status value={register.entries[student.id]!} />
          </Row>
        ))}
      </Rows>
      {pending ? (
        <Message tone="info">{t("attendance.correctionPending")}</Message>
      ) : (
        <div>
          <FormDialog
            trigger={t("attendance.requestCorrection")}
            title={t("attendance.requestCorrection")}
            description={t("attendance.correctionHint")}
          >
            {(close) => <CorrectionForm page={page} register={register} onDone={close} />}
          </FormDialog>
        </div>
      )}
      {register.corrections.length > 0 && (
        <section>
          <h3 className="font-semibold">{t("requests.corrections")}</h3>
          <Rows>
            {register.corrections.map((item) => (
              <Row key={item.id} className="items-start">
                <div className="min-w-0 flex-1 basis-60">
                  {item.changes.map((change) => (
                    <p key={change.student_id} className="font-medium">
                      {t("requests.change", {
                        name: studentName(change.student_id),
                        from: t(`status.${change.from}`),
                        to: t(`status.${change.to}`),
                      })}
                    </p>
                  ))}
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

function CorrectionForm({
  page,
  register,
  onDone,
}: {
  page: RegisterPage;
  register: NonNullable<RegisterPage["register"]>;
  onDone: () => void;
}) {
  const { t } = useFacultyFormat();
  const [marks, setMarks] = useState<Marks>(register.entries);
  const request = useSend();
  return (
    <FacultyForm
      fields={[{ name: "reason", label: t("requests.reason"), type: "textarea", maxLength: 1000 }]}
      submitLabel={t("requests.send")}
      onSubmit={({ reason }) =>
        request.mutateAsync({
          method: "POST",
          path: `attendance/registers/${register.id}/corrections/`,
          body: {
            reason,
            changes: page.students
              .filter((student) => marks[student.id] !== register.entries[student.id])
              .map((student) => ({ student_id: student.id, status: marks[student.id] })),
          },
        })
      }
      onDone={onDone}
    >
      <div>
        {page.students.map((student) => (
          <StatusPicker
            key={student.id}
            student={student}
            value={marks[student.id]}
            onChange={(status) => setMarks({ ...marks, [student.id]: status })}
          />
        ))}
      </div>
    </FacultyForm>
  );
}
