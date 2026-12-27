"use client";

// The academic year picker above the year-based tabs and lists (Academics,
// Students): a labelled native select, which phones show as their own picker.
// The current year reads "2026–2027 (current)"; names follow the display rule.

import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import { Label } from "@/components/ui/label";
import { localName } from "@/lib/academic-helpers";
import { cn } from "@/lib/utils";
import type { AcademicYear } from "@/types/api";

/** A native <select> styled like the shared text inputs (40 px tall). */
export const nativeSelectClassName =
  "h-(--button-height) w-full min-w-0 rounded-(--button-radius) border border-input bg-background px-(--space-3) text-(length:--font-size-body) text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20";

export interface YearSelectProps {
  years: AcademicYear[];
  /** The selected year's id; undefined shows an empty choice. */
  value: number | undefined;
  onChange: (id: number) => void;
  /** Translated label shown above the select. */
  label: string;
  className?: string;
}

export function YearSelect({ years, value, onChange, label, className }: YearSelectProps) {
  const t = useTranslations("admin.academics.yearSelect");
  const locale = useLocale();
  const id = useId();

  return (
    <div className={cn("flex flex-col gap-(--space-2) sm:w-64", className)}>
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value === undefined ? "" : String(value)}
        onChange={(event) => onChange(Number(event.target.value))}
        className={nativeSelectClassName}
      >
        {value === undefined && <option value="" disabled />}
        {years.map((year) => {
          const name = localName(year.name, year.name_my, locale);
          return (
            <option key={year.id} value={year.id}>
              {year.is_current ? t("current", { name }) : name}
            </option>
          );
        })}
      </select>
    </div>
  );
}
