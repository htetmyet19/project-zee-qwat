import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";

import { useText } from "../_lib/format";
import type { AttendanceStatus } from "../_lib/types";

export type Tone = "success" | "warning" | "error" | "info" | "neutral";

const TONES: Record<Tone, string> = {
  success: "bg-(--success-bg) text-(--success)",
  warning: "bg-(--warning-bg) text-(--warning)",
  error: "bg-(--error-bg) text-(--error)",
  info: "bg-(--info-bg) text-(--info)",
  neutral: "bg-(--neutral-bg) text-(--neutral)",
};

const ATTENDANCE_TONES: Record<AttendanceStatus, Tone> = {
  present: "success",
  late: "warning",
  absent: "error",
  excused: "info",
};

/** A status colour always comes with its text, never colour alone. */
export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <Badge variant="secondary" className={TONES[tone]}>
      {children}
    </Badge>
  );
}

export function AttendanceBadge({ status }: { status: AttendanceStatus }) {
  const { t } = useText();

  return <StatusBadge tone={ATTENDANCE_TONES[status]}>{t(`attendanceStatus.${status}`)}</StatusBadge>;
}
