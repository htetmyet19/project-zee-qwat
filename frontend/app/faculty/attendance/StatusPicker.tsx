"use client";

import { cn } from "cn";
import { Check } from "lucide-react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { ATTENDANCE_STATUSES, type AttendanceStatus } from "@/app/faculty/_lib/attendance";
import type { StudentRef } from "@/app/faculty/_lib/types";

const SELECTED: Record<AttendanceStatus, string> = {
  present: "has-checked:border-(--success) has-checked:bg-(--success-bg) has-checked:text-(--success)",
  late: "has-checked:border-(--warning) has-checked:bg-(--warning-bg) has-checked:text-(--warning)",
  absent: "has-checked:border-(--error) has-checked:bg-(--error-bg) has-checked:text-(--error)",
  excused: "has-checked:border-(--info) has-checked:bg-(--info-bg) has-checked:text-(--info)",
};

/** Real radio buttons, so arrow keys and screen readers work without extra code. */
export function StatusPicker({
  student,
  value,
  invalid,
  disabled,
  onChange,
}: {
  student: StudentRef;
  value: AttendanceStatus | undefined;
  invalid?: boolean;
  disabled?: boolean;
  onChange: (status: AttendanceStatus) => void;
}) {
  const { t, name } = useFacultyFormat();
  return (
    <fieldset
      disabled={disabled}
      className="flex flex-wrap items-center justify-between gap-x-(--space-4) gap-y-(--space-2) border-b py-(--space-3) last:border-0"
    >
      <legend className="float-left min-w-0 flex-1 basis-40 font-semibold">
        {name(student.name)}
        <span className="block text-(length:--font-size-caption) font-normal text-muted-foreground">
          {student.code}
        </span>
        {invalid && <span className="block font-medium text-destructive">{t("attendance.markThis")}</span>}
      </legend>
      <div className="grid w-full grid-cols-4 gap-(--space-1) sm:flex sm:w-auto sm:gap-(--space-2)">
        {ATTENDANCE_STATUSES.map((status) => (
          <label
            key={status}
            className={cn(
              "group flex min-h-11 cursor-pointer items-center justify-center gap-(--space-1) rounded-(--button-radius) border border-input px-(--space-1) text-center font-medium has-checked:border-2 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:cursor-default sm:w-28",
              SELECTED[status],
            )}
          >
            <input
              type="radio"
              name={`status-${student.id}`}
              value={status}
              checked={value === status}
              onChange={() => onChange(status)}
              className="sr-only"
            />
            <Check aria-hidden className="hidden size-4 shrink-0 sm:group-has-checked:block" />
            {t(`status.${status}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
