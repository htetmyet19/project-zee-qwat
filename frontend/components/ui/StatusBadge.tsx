"use client";
import { Ban, Check, CircleDashed, Clock, Info, type LucideIcon, TriangleAlert } from "lucide-react";
import { useLang, type Text } from "@/lib/i18n";

type Tone = "success" | "warning" | "error" | "info" | "neutral";
const TONES: Record<Tone, [string, LucideIcon]> = {
  success: ["bg-success-bg text-success", Check],
  warning: ["bg-warning-bg text-warning", Clock],
  error: ["bg-error-bg text-error", TriangleAlert],
  info: ["bg-info-bg text-info", Info],
  neutral: ["bg-neutral-bg text-neutral", CircleDashed],
};
const STATUS: Record<string, [Tone, ...Text]> = {
  draft: ["neutral", "Not sent yet", "မတင်ရသေး"],
  submitted: ["warning", "Waiting for approval", "ခွင့်ပြုချက်စောင့်"],
  approved: ["success", "Approved", "ခွင့်ပြုပြီး"],
  rejected: ["error", "Not approved", "ခွင့်မပြုပါ"],
  published: ["success", "In use", "အသုံးပြုနေ"],
  pending: ["warning", "To be checked", "စစ်ဆေးရန်"],
  posted: ["success", "Recorded", "စာရင်းဝင်ပြီး"],
  reversed: ["neutral", "Cancelled", "ပယ်ဖျက်ပြီး"],
  paid: ["success", "Paid", "ပေးချေပြီး"],
  partial: ["info", "Partly paid", "တစ်ဝက်တစ်ပျက် ပေးပြီး"],
  open: ["neutral", "Not paid yet", "မပေးရသေး"],
  overdue: ["error", "Late", "ရက်လွန်နေ"],
  credited: ["neutral", "Taken off", "လျှော့ပေးပြီး"],
  done: ["success", "Done", "ပြီးစီး"],
  replaced: ["neutral", "Replaced", "အစားထိုးပြီး"],
  closed: ["neutral", "Closed", "ပိတ်ပြီး"],
  active: ["success", "On", "ဖွင့်ထား"],
  off: ["neutral", "Off", "ပိတ်ထား"],
};

export function StatusBadge({ status, label, tone }: { status: string; label?: Text; tone?: Tone }) {
  const { tx } = useLang();
  const [found, en, my] = STATUS[status] ?? (["neutral", status, status] as const);
  const [color, Icon] = TONES[tone ?? found];
  const Shown = status === "rejected" ? Ban : Icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-semibold whitespace-nowrap ${color}`}>
      <Shown size={14} aria-hidden />
      {tx(label ?? [en, my])}
    </span>
  );
}
