"use client";

// Shared loading indicator: a spinner with a label that screen readers announce
// (role="status"). Use it for a whole section or a table body while data loads.

import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

export interface LoadingProps {
  /** Defaults to "Loading…" in the UI language. */
  label?: string;
  /** Show the label next to the spinner; when false it is for screen readers only. */
  showLabel?: boolean;
  className?: string;
}

export function Loading({ label, showLabel = true, className }: LoadingProps) {
  const t = useTranslations("common");
  const text = label ?? t("loading");

  return (
    <div
      role="status"
      className={cn("flex items-center justify-center gap-(--space-2) py-(--space-6) text-muted-foreground", className)}
    >
      <LoaderCircle aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />
      <span className={showLabel ? undefined : "sr-only"}>{text}</span>
    </div>
  );
}
