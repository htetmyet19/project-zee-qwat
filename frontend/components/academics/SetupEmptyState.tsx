"use client";

// "Do this first" block for the academic setup order: year, then grades, then
// sections, then subjects, then each grade's curriculum (see `setupStep`).
// By default its button goes to the Academics tab where that step is done,
// keeping the selected year; pass `action` when the step is done right here
// (e.g. an "Add grade" button on the Grades & sections tab).
// Needs a <Suspense> boundary above it (useSearchParams).

import { BookOpen, CalendarDays, Layers, LayoutGrid, ListChecks, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import type { SetupStep } from "@/lib/academic-helpers";

const STEP_TAB: Record<SetupStep, string> = {
  year: "years",
  grade: "classes",
  section: "classes",
  subject: "subjects",
  curriculum: "subjects",
};

const STEP_ICON: Record<SetupStep, LucideIcon> = {
  year: CalendarDays,
  grade: Layers,
  section: LayoutGrid,
  subject: BookOpen,
  curriculum: ListChecks,
};

export interface SetupEmptyStateProps {
  step: SetupStep;
  /** Replaces the default "Go to …" link. */
  action?: ReactNode;
  className?: string;
}

export function SetupEmptyState({ step, action, className }: SetupEmptyStateProps) {
  const t = useTranslations("admin.academics.setup");
  const searchParams = useSearchParams();
  const query = new URLSearchParams(searchParams.toString());
  query.set("tab", STEP_TAB[step]);

  return (
    <EmptyState
      icon={STEP_ICON[step]}
      title={t(`${step}.title`)}
      description={t(`${step}.description`)}
      className={className}
      action={
        action ?? (
          <Button variant="outline" asChild className="px-(--space-4)">
            <Link href={`/admin/academics?${query.toString()}`}>{t(`${step}.action`)}</Link>
          </Button>
        )
      }
    />
  );
}
