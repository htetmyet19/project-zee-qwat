"use client";

// Small building blocks for student pages. StatusBadge and the loading, error
// and empty states overlap with shared components Admin plans to build: swap
// them in here when they exist.

import type { UseQueryResult } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, CircleAlert, CircleCheck, CircleX, Clock, FlaskConical, Info, type LucideIcon, Minus } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

import { createDisplay } from "../_lib/display";
import type { RequestType } from "../_lib/types";

export function PageHeader({ page }: { page: string }) {
  const t = useTranslations("students");
  return (
    <div>
      <Link
        href="/students"
        className="mb-(--space-2) inline-flex min-h-11 items-center gap-(--space-2) rounded text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>
      <h1 className="text-(length:--font-size-page) font-semibold">{t(`${page}.title`)}</h1>
      <p className="text-muted-foreground">{t(`${page}.subtitle`)}</p>
    </div>
  );
}

/** Must be on every page that shows anything from mocks.ts. */
export function SampleNotice() {
  const t = useTranslations("students");
  return (
    <p role="note" className="flex items-start gap-(--space-2) rounded-(--button-radius) bg-(--info-bg) px-(--space-3) py-(--space-2) text-(--info)">
      <FlaskConical aria-hidden className="mt-1 size-4 shrink-0" />
      {t("sample")}
    </p>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-(--card-radius) border bg-card p-(--card-padding) max-sm:p-(--space-4)">
      {title && <h2 className="mb-(--space-3) text-(length:--font-size-section) font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

/** Loading, error and empty states for one query, then its content. */
export function QueryView<T>({
  query,
  isEmpty,
  empty,
  children,
}: {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: string;
  children: (data: T) => ReactNode;
}) {
  const t = useTranslations("students.states");
  if (query.data !== undefined) {
    return isEmpty?.(query.data) ? (
      <p className="py-(--space-4) text-muted-foreground">{empty ?? t("empty")}</p>
    ) : (
      children(query.data)
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-(--space-3)">
        <p className="text-(--error)">{t("error")}</p>
        <Button variant="outline" className="h-11" onClick={() => query.refetch()}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="flex flex-col gap-(--space-3)">
      <span className="sr-only">{t("loading")}</span>
      {[0, 1, 2].map((row) => (
        <div key={row} className="h-5 rounded bg-muted motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y">{children}</ul>;
}

export function Row({
  title,
  detail,
  trailing,
}: {
  title: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-(--space-3) py-(--space-3) first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <p className="font-medium wrap-anywhere">{title}</p>
        {detail && <div className="text-muted-foreground wrap-anywhere">{detail}</div>}
      </div>
      {trailing && <div className="max-w-1/2 shrink-0 text-right">{trailing}</div>}
    </li>
  );
}

/** `compact` keeps two columns on phones, for short values. */
export function Facts({ items, compact = false }: { items: [label: string, value: ReactNode][]; compact?: boolean }) {
  return (
    <dl className={`grid gap-(--space-4) ${compact ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-2"}`}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-(length:--font-size-caption) text-muted-foreground">{label}</dt>
          <dd className="font-medium wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One big button on the home page: where it goes, and the one fact worth knowing. */
export function HomeTile({
  label,
  fact,
  urgent = false,
  icon: Icon,
  href,
}: {
  label: string;
  fact?: string;
  urgent?: boolean;
  icon: LucideIcon;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-20 min-w-0 items-center gap-(--space-3) rounded-(--card-radius) border bg-card p-(--space-4) outline-none transition-colors duration-150 hover:bg-(--hover-bg) focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-(--button-radius) bg-(--active-bg) text-(--active-text)">
        <Icon aria-hidden className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        {fact && (
          <span className={`flex items-start gap-1 wrap-anywhere ${urgent ? "font-medium text-(--error)" : "text-muted-foreground"}`}>
            {urgent && <CircleAlert aria-hidden className="mt-1 size-4 shrink-0" />}
            {fact}
          </span>
        )}
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

const TONES = {
  success: ["bg-(--success-bg) text-(--success)", CircleCheck],
  warning: ["bg-(--warning-bg) text-(--warning)", Clock],
  error: ["bg-(--error-bg) text-(--error)", CircleX],
  info: ["bg-(--info-bg) text-(--info)", Info],
  neutral: ["bg-(--neutral-bg) text-(--neutral)", Minus],
} as const;

const STATUS_TONES = {
  present: "success",
  late: "warning",
  absent: "error",
  excused: "info",
  pending: "warning",
  approved: "success",
  rejected: "error",
  cancelled: "neutral",
  paid: "success",
  unpaid: "warning",
  overdue: "error",
  distinction: "info",
  pass: "success",
  below: "error",
} as const satisfies Record<string, keyof typeof TONES>;
export type Status = keyof typeof STATUS_TONES;

export function StatusBadge({ status }: { status: Status }) {
  const t = useTranslations("students.status");
  const [colours, Icon] = TONES[STATUS_TONES[status]];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-(length:--font-size-caption) font-medium ${colours}`}>
      <Icon aria-hidden className="size-3.5" />
      {t(status)}
    </span>
  );
}

export function FormMessage({ tone, children }: { tone: "success" | "error"; children: ReactNode }) {
  const Icon = tone === "success" ? CircleCheck : CircleAlert;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-(--space-2) rounded-(--button-radius) px-(--space-3) py-(--space-2) ${TONES[tone][0]}`}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

export function useDisplay() {
  return createDisplay(useTranslations("students"), useLocale());
}

/** A link that opens the request form with its type already chosen. */
export function RequestLink({ type, label }: { type: RequestType; label: string }) {
  return (
    <Button asChild variant="outline" className="h-auto min-h-11 w-full whitespace-normal py-(--space-2) sm:w-fit">
      <Link href={`/students/requests?type=${type}`}>{label}</Link>
    </Button>
  );
}
