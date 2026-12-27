"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useUnsavedWarning } from "@/app/faculty/_lib/hooks/use-unsaved-warning";
import { ATTENDANCE_STATUSES, countMarks, markRest, type Marks } from "@/app/faculty/_lib/attendance";
import { readError } from "@/app/faculty/_lib/errors";
import { useDraft, useSend } from "@/app/faculty/_lib/api";
import type { RegisterPage } from "@/app/faculty/_lib/types";

import { ConfirmDialog } from "../_components/dialogs";
import { EmptyState, ErrorMessage } from "../_components/ui";
import { StatusPicker } from "./StatusPicker";

export function TakeRegister({ page }: { page: RegisterPage }) {
  const { t, number } = useFacultyFormat();
  // Marks survive switching class, page or language until they are submitted.
  const [draft, setDraft] = useDraft<Marks>(`attendance/${page.class.id}/${page.date}/${page.slot_id ?? ""}`);
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const submit = useSend();
  const marks = draft ?? {};
  const ids = page.students.map((student) => student.id);
  const counts = countMarks(marks, ids);
  const invalid = readError(submit.error).fields;
  useUnsavedWarning(Object.keys(marks).length > 0);

  if (ids.length === 0) {
    return <EmptyState title={t("attendance.noStudents")} />;
  }

  function send() {
    submit.mutate(
      {
        method: "POST",
        path: "attendance/register/",
        body: {
          class_id: page.class.id,
          date: page.date,
          slot_id: page.slot_id,
          entries: ids.map((id) => ({ student_id: id, status: marks[id] })),
        },
      },
      { onSuccess: () => setDraft(undefined), onSettled: () => setConfirming(false) },
    );
  }

  const totals = (
    <p className="flex flex-wrap gap-x-(--space-4)">
      {ATTENDANCE_STATUSES.map((status) => (
        <span key={status}>
          {t(`status.${status}`)} <b>{number(counts[status])}</b>
        </span>
      ))}
    </p>
  );

  return (
    <>
      <p className="mb-(--space-2) text-muted-foreground">{t("attendance.instructions")}</p>
      {page.students.map((student) => (
        <StatusPicker
          key={student.id}
          student={student}
          value={marks[student.id]}
          invalid={submit.isError && student.id in invalid}
          disabled={submit.isPending}
          onChange={(status) => setDraft({ ...marks, [student.id]: status })}
        />
      ))}
      <div className="sticky bottom-0 -mx-(--space-4) -mb-(--space-4) flex flex-col gap-(--space-3) rounded-b-(--card-radius) border-t bg-card p-(--space-4) md:-mx-(--card-padding) md:-mb-(--card-padding) md:px-(--card-padding)">
        {submit.isError && <ErrorMessage error={submit.error} />}
        <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
          <div aria-live="polite">
            <p className="font-semibold">
              {counts.left > 0 ? t("attendance.left", { count: number(counts.left) }) : t("attendance.allMarked")}
            </p>
            {totals}
          </div>
          <div className="grid w-full grid-flow-col auto-cols-fr gap-(--space-2) sm:flex sm:w-auto">
            {counts.left > 0 && (
              <Button
                variant="outline"
                onClick={() => setDraft(markRest(marks, ids))}
                className="h-auto min-h-11 py-(--space-2) leading-normal whitespace-normal px-(--space-4) md:min-h-(--button-height)"
              >
                {t("attendance.markRest")}
              </Button>
            )}
            <Button
              ref={opener}
              disabled={counts.left > 0 || submit.isPending}
              onClick={() => setConfirming(true)}
              className="h-auto min-h-11 py-(--space-2) leading-normal whitespace-normal px-(--space-4) md:min-h-(--button-height)"
            >
              {t("attendance.submit")}
            </Button>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t("attendance.confirmTitle")}
        description={t("attendance.confirmText")}
        confirm={t("attendance.submit")}
        pending={submit.isPending}
        onConfirm={send}
        onClose={() => setConfirming(false)}
        returnFocusTo={opener}
      >
        {totals}
      </ConfirmDialog>
    </>
  );
}
