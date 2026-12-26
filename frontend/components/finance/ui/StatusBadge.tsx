"use client";
import { Ban, Check, CircleDashed, Clock, Info, type LucideIcon, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useLang, type Text } from "@/lib/finance/i18n";

type Tone = "success" | "warning" | "error" | "info" | "neutral";
const TONES: Record<Tone, [string, LucideIcon]> = {
  success: ["bg-(--success-bg) text-(--success)", Check],
  warning: ["bg-(--warning-bg) text-(--warning)", Clock],
  error: ["bg-(--error-bg) text-(--error)", TriangleAlert],
  info: ["bg-(--info-bg) text-(--info)", Info],
  neutral: ["bg-(--neutral-bg) text-(--neutral)", CircleDashed],
};
const STATUS: Record<string, [Tone, Text]> = {
  draft: ["neutral", "ui.notSentYet"],
  submitted: ["warning", "common.waitingForApproval"],
  approved: ["success", "ui.approved"],
  rejected: ["error", "ui.notApproved"],
  published: ["success", "ui.inUse"],
  pending: ["warning", "ui.toBeChecked"],
  posted: ["success", "ui.recorded"],
  reversed: ["neutral", "ui.cancelled"],
  paid: ["success", "ui.paid"],
  partial: ["info", "ui.partlyPaid"],
  open: ["neutral", "ui.notPaidYet"],
  overdue: ["error", "ui.late"],
  credited: ["neutral", "ui.takenOff"],
  done: ["success", "ui.done"],
  replaced: ["neutral", "ui.replaced"],
  closed: ["neutral", "ui.closed"],
  active: ["success", "ui.on"],
  off: ["neutral", "ui.off"],
};

export function StatusBadge({ status, label, tone }: { status: string; label?: Text; tone?: Tone }) {
  const { tx } = useLang();
  const [found, name] = STATUS[status] ?? ["neutral", ""];
  const [color, Icon] = TONES[tone ?? found];
  const Shown = status === "rejected" ? Ban : Icon;
  const text = label ?? name;
  return <Badge variant="secondary" className={`h-auto px-(--space-2) py-1 ${color}`}><Shown aria-hidden />{text ? tx(text) : status}</Badge>;
}
