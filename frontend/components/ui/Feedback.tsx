"use client";
import { Inbox, Loader2, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export function Loading() {
  const { t } = useLang();
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-10 text-muted">
      <Loader2 className="animate-spin" size={20} aria-hidden /> {t("Loading", "ဖွင့်နေသည်")}
    </div>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 p-10 text-center text-muted">
      <Inbox size={28} aria-hidden />
      <p>{children}</p>
      {action}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  const { t, pick } = useLang();
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-btn bg-error-bg px-3 py-2 font-medium text-error">
      <TriangleAlert size={18} aria-hidden className="mt-1 shrink-0" />
      <span>{error instanceof ApiError ? pick(error.text) : t("Something went wrong.", "တစ်ခုခု မှားသွားပါတယ်။")}</span>
    </p>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-btn bg-info-bg px-3 py-2 text-info">{children}</p>;
}
