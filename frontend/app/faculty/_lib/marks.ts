// Client-side checks for quick feedback. Django repeats every one of them.

import { toLatinDigits } from "./digits";

export interface MarkRules {
  max_mark: number;
  decimal_places: number;
}

export interface MarkRow {
  id: string;
  mark: string;
  absent: boolean;
}

export type MarkError = "required" | "invalid_number" | "above_maximum";

export function parseMark(text: string, rules: MarkRules): { value: number } | { error: MarkError } {
  const latin = toLatinDigits(text).trim();
  if (latin === "") {
    return { error: "required" };
  }
  const match = /^\d{1,4}(?:\.(\d{1,2}))?$/.exec(latin);
  if (!match || (match[1]?.length ?? 0) > rules.decimal_places) {
    return { error: "invalid_number" };
  }
  const value = Number(latin);
  return value > rules.max_mark ? { error: "above_maximum" } : { value };
}

/** Student ID -> problem, in roster order. A blank is only a problem when submitting. */
export function checkRows(rows: readonly MarkRow[], rules: MarkRules, submitting: boolean): Record<string, MarkError> {
  const errors: Record<string, MarkError> = {};
  for (const row of rows) {
    const result = row.absent ? { value: 0 } : parseMark(row.mark, rules);
    if ("error" in result && (submitting || result.error !== "required")) {
      errors[row.id] = result.error;
    }
  }
  return errors;
}

export function gradeFor(
  mark: number,
  paper: { max_mark: number; grade_bands: readonly { label: string; min_percent: number }[] },
): string | null {
  const percent = (mark / paper.max_mark) * 100;
  return paper.grade_bands.find((band) => percent >= band.min_percent)?.label ?? null;
}
