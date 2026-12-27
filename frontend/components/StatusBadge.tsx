"use client";

// Shared status badges. Colour is never the only signal: every badge has a
// text label (and a dot, so it still reads as a status in greyscale).
//
// - `StatusBadge` shows a user account status with its translated label.
// - `ToneBadge` is the building block for other modules' statuses (paid,
//   overdue, present, ...): pick a tone and pass your own translated label.

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { UserStatus } from "@/types/api";

export type StatusTone = "success" | "warning" | "error" | "info" | "neutral";

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "bg-(--success-bg) text-(--success)",
  warning: "bg-(--warning-bg) text-(--warning)",
  error: "bg-(--error-bg) text-(--error)",
  info: "bg-(--info-bg) text-(--info)",
  neutral: "bg-(--neutral-bg) text-(--neutral)",
};

export function ToneBadge({ tone, children, className }: { tone: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-(--space-1) rounded-full px-(--space-2) py-0.5 text-(length:--font-size-caption) font-medium whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

const USER_STATUS_TONE: Record<UserStatus, StatusTone> = {
  active: "success",
  pending: "warning",
  inactive: "neutral",
};

export function StatusBadge({ status, className }: { status: UserStatus; className?: string }) {
  const t = useTranslations("common.status");
  return (
    <ToneBadge tone={USER_STATUS_TONE[status]} className={className}>
      {t(status)}
    </ToneBadge>
  );
}
