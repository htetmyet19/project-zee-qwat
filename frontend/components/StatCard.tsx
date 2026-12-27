"use client";

// Shared metric card for dashboards: a label, a big number and an icon. The
// label and value are a <dt>/<dd> pair, so screen readers read them together
// ("Total students, 12"). Pass `value={undefined}` while the number loads; the
// card keeps its size and shows a skeleton. A number is formatted for the UI
// language; a string is shown as given, so the caller formats it (e.g. "50+",
// or "—" for no value). An optional `note` is a muted line below the pair
// (e.g. "2 need you"). Lay several out in a grid as the admin dashboard does:
// `grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-(--space-4)`,
// which drops to one column on phones (min(100%, ...) stops a card
// overflowing a screen narrower than 14rem).

import type { LucideIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface StatCardProps {
  /** Translated label, e.g. "Total students". */
  label: string;
  /**
   * The number, formatted for the UI language; or preformatted text shown as
   * given (e.g. "50+"); `undefined` while loading.
   */
  value: number | string | undefined;
  icon: LucideIcon;
  /** Optional muted line below the label and value, e.g. "2 need you". */
  note?: ReactNode;
  className?: string;
}

export function StatCard({ label, value, icon: Icon, note, className }: StatCardProps) {
  const t = useTranslations("common");
  const format = useFormatter();
  const loading = value === undefined;

  return (
    <div
      aria-busy={loading || undefined}
      className={cn(
        "flex items-start justify-between gap-(--space-4) rounded-(--card-radius) border bg-card p-(--card-padding)",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-(--space-2)">
        <dl className="flex min-w-0 flex-col gap-(--space-2)">
          <dt className="text-muted-foreground wrap-break-word">{label}</dt>
          <dd className="text-(length:--font-size-page) leading-tight font-semibold text-foreground tabular-nums">
            {loading ? (
              <>
                <span
                  aria-hidden
                  className="block h-[1.25em] w-16 animate-pulse rounded-(--button-radius) bg-(--neutral-bg) motion-reduce:animate-none"
                />
                <span className="sr-only">{t("loading")}</span>
              </>
            ) : typeof value === "string" ? (
              value
            ) : (
              format.number(value)
            )}
          </dd>
        </dl>
        {note ? <p className="text-muted-foreground wrap-break-word">{note}</p> : null}
      </div>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(--brand-accent) text-(--brand-primary)">
        <Icon aria-hidden className="size-5" />
      </span>
    </div>
  );
}
