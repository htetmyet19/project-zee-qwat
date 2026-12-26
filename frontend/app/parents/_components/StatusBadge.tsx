import { cn } from "cn";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";

import { useText } from "../_lib/format";
import type { AttendanceStatus, InvoiceStatus, InvoiceView } from "../_lib/types";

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
export function StatusBadge({
  tone,
  className,
  children,
}: {
  tone: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Badge variant="secondary" className={cn(TONES[tone], className)}>
      {children}
    </Badge>
  );
}

/** Marks the portal as a demo. Remove it when _lib/data.ts uses the real API. */
export function SampleDataBadge({ className }: { className?: string }) {
  const { t } = useText();

  return (
    <StatusBadge tone="info" className={className}>
      {t("sampleData")}
    </StatusBadge>
  );
}

export function AttendanceBadge({ status }: { status: AttendanceStatus }) {
  const { t } = useText();

  return <StatusBadge tone={ATTENDANCE_TONES[status]}>{t(`attendanceStatus.${status}`)}</StatusBadge>;
}

const INVOICE_TONES: Record<InvoiceStatus, Tone> = {
  paid: "success",
  partlyPaid: "warning",
  unpaid: "neutral",
};

/** How much is paid, plus a second badge when the rest is overdue. */
export function InvoiceBadges({ invoice }: { invoice: Pick<InvoiceView, "status" | "overdue"> }) {
  const { t } = useText();

  return (
    <span className="flex flex-wrap gap-(--space-1)">
      <StatusBadge tone={INVOICE_TONES[invoice.status]}>{t(`fees.status.${invoice.status}`)}</StatusBadge>
      {invoice.overdue && <StatusBadge tone="error">{t("fees.status.overdue")}</StatusBadge>}
    </span>
  );
}
