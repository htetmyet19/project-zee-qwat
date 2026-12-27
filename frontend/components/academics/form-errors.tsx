"use client";

// How errors show on the academic setup and student forms: the text for a
// message (a Zod key from lib/academic-forms.ts or one of the API's exact
// messages, both in the UI language), putting a save error's field messages
// on their fields, and the inline alert above a form.

import { useTranslations } from "next-intl";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import { academicMessageKey } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";

/**
 * Text for a form or API message in the UI language: a Zod key
 * (`admin.academics.errors.*`), else one of the contract's messages
 * (`admin.academics.messages.*`), else the message as sent.
 */
export function useAcademicText(): (message: string) => string {
  const t = useTranslations("admin.academics");
  return (message) => {
    if (t.has(`errors.${message}`)) {
      return t(`errors.${message}`);
    }
    const key = academicMessageKey(message);
    return key ? t(`messages.${key}`) : message;
  };
}

/**
 * Puts an error from saving a form onto the form: each API field message on
 * its field (as sent; show it through `useAcademicText`). Returns the text for
 * the form's alert, translated: `detail`, and messages for fields the form
 * doesn't show (never dropped); `fallback` when the error says nothing usable
 * (network error, HTML 500 page); or null when everything went on a field.
 */
export function placeServerErrors<F extends FieldValues>(
  error: unknown,
  formFields: readonly Path<F>[],
  setError: UseFormSetError<F>,
  text: (message: string) => string,
  fallback: string,
): string | null {
  if (!(error instanceof ApiError)) {
    return fallback;
  }
  const { form, fields } = apiErrorToFieldErrors(error);
  const unplaced: string[] = [];
  let first = true;
  for (const [name, message] of Object.entries(fields)) {
    if ((formFields as readonly string[]).includes(name)) {
      setError(name as Path<F>, { type: "server", message }, { shouldFocus: first });
      first = false;
    } else {
      unplaced.push(text(message));
    }
  }
  if (form) {
    unplaced.unshift(text(form));
  }
  if (unplaced.length > 0) {
    return unplaced.join(" ");
  }
  return Object.keys(fields).length === 0 ? fallback : null;
}

/** The inline alert above a form or in a confirm dialog. */
export function FormAlert({ children }: { children: string }) {
  return (
    <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
      {children}
    </p>
  );
}
