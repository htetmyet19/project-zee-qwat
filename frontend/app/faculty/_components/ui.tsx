"use client";

// Small building blocks used by every Faculty page. StatusBadge, EmptyState
// and QueryState are named in the team guide but not shared yet; move them to
// components/ when another portal needs them.

import type { UseQueryResult } from "@tanstack/react-query";
import { cn } from "cn";
import { ChevronRight, CircleAlert, CircleCheck, Paperclip } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { readError } from "@/app/faculty/_lib/errors";
import { fileUrl } from "@/app/faculty/_lib/api";
import type { FileRef } from "@/app/faculty/_lib/types";

export function PageHeader({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="mb-(--space-6) flex flex-wrap items-start justify-between gap-(--space-3)">
      <div className="min-w-0">
        <h1 className="text-(length:--font-size-page) font-semibold">{title}</h1>
        {hint && <p className="mt-(--space-1) max-w-prose text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("min-w-0 rounded-(--card-radius) border bg-card p-(--space-4) md:p-(--card-padding)", className)}
    >
      {(title || action) && (
        <div className="mb-(--space-4) flex flex-wrap items-center justify-between gap-(--space-3)">
          {title && <h2 className="text-(length:--font-size-section) font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Rows separated by thin lines. */
export function Rows({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn("divide-y", className)} {...props} />;
}

export function Row({ className, ...props }: ComponentProps<"li">) {
  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-(--space-4) gap-y-(--space-2) py-(--space-3)",
        className,
      )}
      {...props}
    />
  );
}

const TONES = {
  success: "bg-(--success-bg) text-(--success)",
  warning: "bg-(--warning-bg) text-(--warning)",
  error: "bg-(--error-bg) text-(--error)",
  info: "bg-(--info-bg) text-(--info)",
  neutral: "bg-(--neutral-bg) text-(--neutral)",
} as const;
export type Tone = keyof typeof TONES;

const STATUS_TONES: Record<string, Tone> = {
  present: "success",
  late: "warning",
  absent: "error",
  excused: "info",
  leave: "info",
  pending: "warning",
  approved: "success",
  rejected: "error",
  draft: "neutral",
  published: "success",
  archived: "neutral",
  submitted: "info",
  returned: "warning",
  not_started: "neutral",
  sent: "success",
  active: "success",
  inactive: "neutral",
};

/** Colour is never the only signal: the badge always shows its text. */
export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center rounded-full px-(--space-3) py-(--space-1) text-(length:--font-size-caption) font-semibold",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Status({ value }: { value: string }) {
  const { t } = useFacultyFormat();
  return <StatusBadge tone={STATUS_TONES[value] ?? "neutral"}>{t(`status.${value}`)}</StatusBadge>;
}

export function Message({ tone, children }: { tone: "success" | "error" | "info" | "warning"; children: ReactNode }) {
  const Icon = tone === "success" ? CircleCheck : CircleAlert;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-(--space-2) rounded-(--button-radius) px-(--space-3) py-(--space-2)",
        TONES[tone],
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function ErrorMessage({ error }: { error: unknown }) {
  const { t, error: text } = useFacultyFormat();
  return (
    <Message tone="error">
      {text(error)}
      {readError(error).code === "signed_out" && (
        <Link href="/login" className="ml-(--space-2) font-semibold underline">
          {t("actions.signIn")}
        </Link>
      )}
    </Message>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-(--space-4) text-center text-muted-foreground">{children}</p>;
}

export function Loading() {
  const { t } = useFacultyFormat();
  return (
    <div role="status" className="flex flex-col gap-(--space-3)">
      <span className="sr-only">{t("state.loading")}</span>
      <div className="h-24 animate-pulse rounded-(--card-radius) bg-(--neutral-bg)" />
      <div className="h-40 animate-pulse rounded-(--card-radius) bg-(--neutral-bg)" />
    </div>
  );
}

/** Loading, error with retry, or the data. Stale data stays visible if a refresh fails. */
export function QueryState<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const { t } = useFacultyFormat();
  if (query.data !== undefined) {
    return (
      <>
        {query.isError && (
          <div className="mb-(--space-4)">
            <ErrorMessage error={query.error} />
          </div>
        )}
        {children(query.data)}
      </>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-(--space-3)">
        <ErrorMessage error={query.error} />
        <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
          {t("actions.retry")}
        </Button>
      </div>
    );
  }
  return <Loading />;
}

const CONTROL =
  "w-full min-w-0 rounded-(--button-radius) border border-input bg-card px-(--space-3) text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive md:text-sm";

/** A native select: quick on slow phones, and it uses the phone's own picker. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(CONTROL, "h-11 md:h-(--button-height)", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea rows={4} className={cn(CONTROL, "py-(--space-2)", className)} {...props} />;
}

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(CONTROL, "h-11 md:h-(--button-height)", className)} {...props} />;
}

/** A file's name, as a download link when the file can be downloaded. */
export function FileLink({ file }: { file: FileRef }) {
  const url = fileUrl(file.id);
  const style = "inline-flex min-h-11 min-w-0 items-center gap-(--space-2) font-medium md:min-h-0";
  const content = (
    <>
      <Paperclip aria-hidden className="size-4 shrink-0" />
      <span className="break-all">{file.name}</span>
    </>
  );
  return url ? (
    <a href={url} download className={cn(style, "text-primary underline-offset-4 hover:underline")}>
      {content}
    </a>
  ) : (
    <span className={style}>{content}</span>
  );
}

/** A list that stays folded until it is needed. */
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-(--space-1) font-semibold text-primary [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 shrink-0 group-open:rotate-90" />
        {label}
      </summary>
      {children}
    </details>
  );
}

/** Text a person typed: shown exactly as written, with its line breaks. */
export function Written({ children }: { children: string }) {
  return <p className="wrap-anywhere whitespace-pre-line">{children}</p>;
}

/** Filter-style buttons ("Day | Week"). */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-(--space-2)">
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          variant={option.value === value ? "default" : "outline"}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="h-11 px-(--space-4) md:h-(--button-height)"
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
