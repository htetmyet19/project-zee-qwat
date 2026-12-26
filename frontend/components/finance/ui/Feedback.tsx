"use client";
import { Inbox, Loader2, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { FinanceError } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";

export function Loading() {
  const { t } = useLang();
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-10 text-(--text-secondary)">
      <Loader2 className="animate-spin" size={20} aria-hidden /> {t("ui.loading")}
    </div>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 p-10 text-center text-(--text-secondary)">
      <Inbox size={28} aria-hidden />
      <p>{children}</p>
      {action}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  const { t, say } = useLang();
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-(--button-radius) bg-(--error-bg) px-3 py-2 font-medium text-(--error)">
      <TriangleAlert size={18} aria-hidden className="mt-1 shrink-0" />
      <span>{error instanceof FinanceError ? say(error.text) : t("ui.somethingWentWrong")}</span>
    </p>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-(--button-radius) bg-(--info-bg) px-3 py-2 text-(--info)">{children}</p>;
}
