// Which colour and text each of our statuses has. The badge itself is the shared
// ToneBadge; the shared StatusBadge only knows the status of a user account.

import { type StatusTone, ToneBadge } from "@/components/StatusBadge";

import { useText } from "../_lib/format";
import type { AttendanceStatus, InvoiceStatus, InvoiceView, PaymentStatus } from "../_lib/types";

const ATTENDANCE_TONES: Record<AttendanceStatus, StatusTone> = {
  present: "success",
  late: "warning",
  absent: "error",
  excused: "info",
};

/** Marks the portal as a demo. Remove it when _lib/data.ts uses the real API. */
export function SampleDataBadge({ className }: { className?: string }) {
  const { t } = useText();

  return (
    <ToneBadge tone="info" className={className}>
      {t("sampleData")}
    </ToneBadge>
  );
}

export function AttendanceBadge({ status }: { status: AttendanceStatus }) {
  const { t } = useText();

  return <ToneBadge tone={ATTENDANCE_TONES[status]}>{t(`attendanceStatus.${status}`)}</ToneBadge>;
}

const INVOICE_TONES: Record<InvoiceStatus, StatusTone> = {
  paid: "success",
  partlyPaid: "warning",
  unpaid: "neutral",
};

/** How much is paid, plus a second badge when the rest is overdue. */
export function InvoiceBadges({ invoice }: { invoice: Pick<InvoiceView, "status" | "overdue"> }) {
  const { t } = useText();

  return (
    <span className="flex flex-wrap gap-(--space-1)">
      <ToneBadge tone={INVOICE_TONES[invoice.status]}>{t(`fees.status.${invoice.status}`)}</ToneBadge>
      {invoice.overdue && <ToneBadge tone="error">{t("fees.status.overdue")}</ToneBadge>}
    </span>
  );
}

const PAYMENT_TONES: Record<PaymentStatus, StatusTone> = {
  pending: "warning",
  posted: "success",
  rejected: "error",
  reversed: "neutral",
};

/** Where a submitted payment is in Finance's check. */
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useText();

  return (
    // The waiting text is long: let it wrap on a narrow phone.
    <ToneBadge tone={PAYMENT_TONES[status]} className="shrink whitespace-normal">
      {t(`submitted.status.${status}`)}
    </ToneBadge>
  );
}
