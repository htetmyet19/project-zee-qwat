"use client";

// What the two settings cards share when they save. It has three parts:
// - how an API message reads in the UI language
// - where a failed save's errors go
// - the alert / saved line / Save button row under each form

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { isSettingsMessageKey, type SettingsField, settingsFormErrors } from "@/lib/school-settings-form";

/** An API message: a known one in the UI language, others as the server sent them. */
export function useServerText(): (message: string) => string {
  const t = useTranslations("admin.schoolSettings");
  return (message) => (isSettingsMessageKey(message) ? t(`errors.${message}`) : message);
}

/**
 * Puts a failed save's errors on a card. Each message for one of `fields`
 * goes on that field, and the first one is focused. The function returns the
 * text for the card's alert:
 * - the card-wide message, through `text`
 * - `fallback` when there is no message at all
 * - null when every message went on a field
 */
export function applySaveError<F extends FieldValues>(
  error: unknown,
  fields: readonly (SettingsField & Path<F>)[],
  setError: UseFormSetError<F>,
  text: (message: string) => string,
  fallback: string,
): string | null {
  const { fields: messages, form } = settingsFormErrors(error, fields);
  let first = true;
  for (const name of fields) {
    const message = messages[name];
    if (message !== undefined) {
      setError(name, { type: "server", message }, { shouldFocus: first });
      first = false;
    }
  }
  if (form !== undefined) {
    return text(form);
  }
  return first ? fallback : null;
}

export interface SaveRowProps {
  /** The alert above the row, if the last save failed. */
  formError: string | null;
  /** Shows `savedText` in the status line. */
  saved: boolean;
  savedText: string;
  saveText: string;
  pending: boolean;
}

/** The save-error alert, then the "saved" status line and the Save button. */
export function SaveRow({ formError, saved, savedText, saveText, pending }: SaveRowProps) {
  const t = useTranslations("admin.schoolSettings");
  return (
    <>
      {formError && (
        <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
          {formError}
        </p>
      )}
      <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-center sm:justify-end">
        <p role="status" className="flex items-center gap-(--space-1) text-(--success) empty:hidden">
          {saved && (
            <>
              <Check aria-hidden className="size-4" />
              {savedText}
            </>
          )}
        </p>
        <Button type="submit" disabled={pending} className="px-(--space-4)">
          {pending ? t("saving") : saveText}
        </Button>
      </div>
    </>
  );
}
