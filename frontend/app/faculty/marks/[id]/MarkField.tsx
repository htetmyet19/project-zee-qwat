"use client";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import type { MarkRow } from "@/app/faculty/_lib/marks";
import type { StudentRef } from "@/app/faculty/_lib/types";

import { TextInput } from "../../_components/ui";

export const markInputId = (studentId: string) => `mark-${studentId}`;

export function MarkField({
  student,
  row,
  error,
  max,
  grade,
  disabled,
  onChange,
}: {
  student: StudentRef;
  row: MarkRow;
  error?: string;
  max: number;
  grade?: string | null;
  disabled?: boolean;
  onChange: (row: MarkRow) => void;
}) {
  const { t, name, errorText } = useFacultyFormat();
  const id = markInputId(student.id);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-(--space-4) gap-y-(--space-2) py-(--space-3)">
      <label htmlFor={id} className="min-w-0 flex-1 basis-40 font-semibold">
        {name(student.name)}
        <span className="block text-(length:--font-size-caption) font-normal text-muted-foreground">
          {student.code}
        </span>
      </label>
      <div className="flex items-center gap-(--space-3)">
        {grade && <span className="text-muted-foreground">{t("marks.grade", { grade })}</span>}
        <TextInput
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={row.mark}
          disabled={disabled || row.absent}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange({ ...row, mark: event.target.value })}
          className="w-20 scroll-mt-20 scroll-mb-60 text-right tabular-nums"
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-(--space-2)">
          <input
            type="checkbox"
            checked={row.absent}
            disabled={disabled}
            onChange={(event) => onChange({ ...row, absent: event.target.checked, mark: "" })}
            className="size-5 shrink-0 accent-(--brand-primary)"
          />
          {t("status.absent")}
          <span className="sr-only">{name(student.name)}</span>
        </label>
      </div>
      {error && (
        <p id={`${id}-error`} className="w-full font-medium text-destructive">
          {errorText(error, { max })}
        </p>
      )}
    </li>
  );
}
