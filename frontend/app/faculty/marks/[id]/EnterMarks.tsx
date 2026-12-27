"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useUnsavedWarning } from "@/app/faculty/_lib/hooks/use-unsaved-warning";
import { readError } from "@/app/faculty/_lib/errors";
import { checkRows, gradeFor, type MarkRow, parseMark } from "@/app/faculty/_lib/marks";
import { useDraft, useSend } from "@/app/faculty/_lib/api";
import type { MarkSheetPage } from "@/app/faculty/_lib/types";

import { ConfirmDialog } from "../../_components/dialogs";
import { EmptyState, ErrorMessage, Message } from "../../_components/ui";
import { MarkField, markInputId } from "./MarkField";

export function EnterMarks({ sheet }: { sheet: MarkSheetPage }) {
  const { t, number } = useFacultyFormat();
  const { paper, students } = sheet;
  // Only rows the teacher changed; everything else shows the saved value.
  const [draft, setDraft] = useDraft<Record<string, MarkRow>>(`marks/${paper.id}`);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const save = useSend<MarkSheetPage>();
  useUnsavedWarning(draft !== undefined);

  const rows = students.map(
    (student): MarkRow =>
      draft?.[student.id] ?? {
        id: student.id,
        mark: student.mark === null ? "" : String(student.mark),
        absent: student.absent,
      },
  );
  const left = rows.filter((row) => !row.absent && row.mark.trim() === "").length;

  if (students.length === 0) {
    return <EmptyState title={t("attendance.noStudents")} />;
  }

  function showErrors(found: Record<string, string>) {
    setErrors(found);
    const first = students.find((student) => student.id in found);
    if (first) {
      const input = document.getElementById(markInputId(first.id));
      input?.focus({ preventScroll: true });
      // The middle of the screen is never behind the sticky buttons.
      input?.scrollIntoView({ block: "center" });
    }
    return first !== undefined;
  }

  function send(submitting: boolean) {
    save.mutate(
      {
        method: submitting ? "POST" : "PUT",
        path: `marks/${paper.id}/${submitting ? "submit/" : ""}`,
        body: {
          version: sheet.version,
          entries: rows.map((row) => ({ student_id: row.id, mark: row.absent ? null : row.mark, absent: row.absent })),
        },
      },
      {
        onSuccess: () => {
          setErrors({});
          setDraft(undefined);
        },
        onError: (error) => showErrors(readError(error).fields),
        onSettled: () => setConfirming(false),
      },
    );
  }

  function start(submitting: boolean) {
    save.reset();
    if (showErrors(checkRows(rows, paper, submitting))) {
      return;
    }
    if (submitting) {
      setConfirming(true);
    } else {
      send(false);
    }
  }

  return (
    <>
      <p className="mb-(--space-2) text-muted-foreground">{t("marks.instructions")}</p>
      <ul className="divide-y">
        {students.map((student, index) => {
          const row = rows[index];
          const mark = row.absent ? null : parseMark(row.mark, paper);
          return (
            <MarkField
              key={student.id}
              student={student}
              row={row}
              max={paper.max_mark}
              error={errors[student.id]}
              grade={mark && "value" in mark ? gradeFor(mark.value, paper) : null}
              disabled={save.isPending}
              onChange={(next) => {
                setDraft({ ...draft, [student.id]: next });
                setErrors(Object.fromEntries(Object.entries(errors).filter(([id]) => id !== student.id)));
              }}
            />
          );
        })}
      </ul>
      <div className="sticky bottom-0 -mx-(--space-4) -mb-(--space-4) flex flex-col gap-(--space-3) rounded-b-(--card-radius) border-t bg-card p-(--space-4) md:-mx-(--card-padding) md:-mb-(--card-padding) md:px-(--card-padding)">
        {Object.keys(errors).length > 0 && !save.isError && <Message tone="error">{t("errors.marks_invalid")}</Message>}
        {save.isError && <ErrorMessage error={save.error} />}
        {save.isSuccess && draft === undefined && <Message tone="success">{t("marks.saved")}</Message>}
        <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
          <p aria-live="polite" className="font-semibold">
            {left > 0 ? t("marks.left", { count: number(left) }) : t("marks.complete")}
          </p>
          <div className="grid w-full grid-flow-col auto-cols-fr gap-(--space-2) sm:flex sm:w-auto">
            <Button
              variant="outline"
              disabled={save.isPending || draft === undefined}
              onClick={() => start(false)}
              className="h-auto min-h-11 py-(--space-2) leading-normal whitespace-normal px-(--space-4) md:min-h-(--button-height)"
            >
              {save.isPending ? t("state.saving") : t("actions.saveDraft")}
            </Button>
            <Button
              ref={opener}
              disabled={save.isPending}
              onClick={() => start(true)}
              className="h-auto min-h-11 py-(--space-2) leading-normal whitespace-normal px-(--space-4) md:min-h-(--button-height)"
            >
              {t("marks.submit")}
            </Button>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t("marks.confirmTitle")}
        description={t("marks.confirmText")}
        confirm={t("marks.submit")}
        pending={save.isPending}
        onConfirm={() => send(true)}
        onClose={() => setConfirming(false)}
        returnFocusTo={opener}
      />
    </>
  );
}
