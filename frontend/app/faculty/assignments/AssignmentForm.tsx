"use client";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useSend } from "@/app/faculty/_lib/api";
import type { Assignment } from "@/app/faculty/_lib/types";

import { classSubjectValue, splitClassSubject, useClassSubjectField } from "../_components/ClassSubject";
import { FacultyForm } from "../_components/FacultyForm";

export function AssignmentForm({ assignment, onDone }: { assignment?: Assignment; onDone: () => void }) {
  const { t } = useFacultyFormat();
  const { field } = useClassSubjectField();
  const save = useSend<Assignment>();
  return (
    <FacultyForm
      fields={[
        field,
        { name: "title", label: t("assignments.titleField") },
        { name: "instructions", label: t("assignments.instructions"), type: "textarea", maxLength: 5000 },
        { name: "due_at", label: t("assignments.due"), type: "datetime-local" },
        {
          name: "max_points",
          label: t("assignments.maxPoints"),
          type: "number",
          max: 1000,
          hint: t("form.digitsHint"),
        },
        {
          name: "file_id",
          label: t("assignments.attachment"),
          type: "file",
          required: false,
          current: assignment?.attachment,
        },
      ]}
      defaults={
        assignment
          ? {
              class_subject: classSubjectValue(assignment),
              title: assignment.title,
              instructions: assignment.instructions,
              due_at: assignment.due_at,
              max_points: String(assignment.max_points),
            }
          : { class_subject: "", title: "", instructions: "", due_at: "", max_points: "" }
      }
      submitLabel={t("actions.saveDraft")}
      onSubmit={(payload) =>
        save.mutateAsync({
          method: assignment ? "PUT" : "POST",
          path: assignment ? `assignments/${assignment.id}/` : "assignments/",
          body: splitClassSubject(payload),
        })
      }
      onDone={onDone}
    />
  );
}
