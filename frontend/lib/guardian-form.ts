// Validation for the guardian forms (limits mirror the API contract in
// docs/superpowers/plans/2026-12-28-guardians.md), how a link's API errors land
// on the form, and small helpers for the guardian screens.

import { z } from "zod";

import { readPage } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api";
import { normalizePhone } from "@/lib/mm-phone";
import { apiErrorToFieldErrors, type FormErrors } from "@/lib/user-form";
import type { Guardian, GuardianLink } from "@/types/guardians";

// Error messages are keys under `admin.guardians.errors` in messages/*.json,
// so the forms show them in the UI language (see useGuardianText).

export const RELATIONS = ["mother", "father", "grandparent", "guardian"] as const;

/** A guardian's details. The output's phone is the saved form, `09…`; the email is lowercase. */
export const guardianSchema = z.object({
  full_name: z.string("required").trim().min(1, "required").max(150, "tooLong"),
  name_my: z.string().trim().max(150, "tooLong"),
  // Zod 4 keeps running checks after a failed min(1) unless `abort` is set,
  // so an empty phone would also get phoneInvalid.
  phone: z
    .string("required")
    .trim()
    .min(1, { error: "required", abort: true })
    .refine((phone) => normalizePhone(phone) !== null, "phoneInvalid")
    .transform((phone) => normalizePhone(phone) as string),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "tooLong")
    .refine((email) => email === "" || z.email().safeParse(email).success, "emailInvalid"),
});

export type GuardianFormInput = z.input<typeof guardianSchema>;
export type GuardianFormValues = z.output<typeof guardianSchema>;

/** A link's own fields. */
export const linkFlagsSchema = z.object({
  relation: z.enum(RELATIONS, "relationRequired"),
  pays_fees: z.boolean(),
  teachers_may_contact: z.boolean(),
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * `apiErrorToFieldErrors` for a link's save, which also lifts the new
 * guardian's field errors (`{"new_guardian": {"phone": [msg]}}`) to top-level
 * fields (`fields.phone`), so they show on the form's own inputs.
 */
export function linkErrorToFieldErrors(err: ApiError): FormErrors {
  const result = apiErrorToFieldErrors(err);
  if (isRecord(err.data) && isRecord(err.data.new_guardian)) {
    const nested = apiErrorToFieldErrors(new ApiError(err.status, err.data.new_guardian));
    Object.assign(result.fields, nested.fields);
    if (nested.form !== undefined) {
      result.form ??= nested.form;
    }
  }
  return result;
}

/** The student's fee payer: the link with `pays_fees`, other than link `except` (the one being edited). */
export function currentPayer(links: GuardianLink[], except?: number): GuardianLink | undefined {
  return links.find((link) => link.pays_fees && link.id !== except);
}

/** The guardians already recorded with this (normalized) phone. */
export function matchingPhone(guardians: Guardian[], phone: string): Guardian[] {
  return guardians.filter((guardian) => guardian.phone === phone);
}

export type GuardianFilters = { search: string; page: number };

/** The guardian list's filters from the URL. */
export function readGuardianFilters(params: URLSearchParams): GuardianFilters {
  return { search: params.get("search") ?? "", page: readPage(params) };
}
