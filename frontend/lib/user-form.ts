// The create/edit user form: its validation (mirrors SchoolUserWriteSerializer
// and the User model's limits) and how API errors land on it.

import { z } from "zod";

import type { ApiError } from "@/lib/api";
import { SCHOOL_ROLES } from "@/lib/roles";

// Error messages are keys under `admin.users.form.errors` in messages/*.json,
// so the form shows them in the UI language: t(`errors.${message}`).
export const userFormSchema = z.object({
  email: z.string().trim().max(254, "emailInvalid").pipe(z.email("emailInvalid")),
  full_name: z.string().trim().min(1, "nameRequired").max(150, "nameTooLong"),
  phone: z.string().trim().max(30, "phoneTooLong").optional(),
  role: z.enum(SCHOOL_ROLES, "roleRequired"),
  preferred_language: z.enum(["en", "my"], "languageRequired").default("en"),
});

export type UserFormInput = z.input<typeof userFormSchema>;
export type UserFormValues = z.output<typeof userFormSchema>;

export interface FormErrors {
  /** A message for the whole form: a business rule (`detail`) or `non_field_errors`. */
  form?: string;
  /** The first message for each field, keyed by API field name. */
  fields: Record<string, string>;
}

// The exact AccountRuleError messages from backend/apps/accounts/services.py
// (plan Task 11), mapped to keys under `admin.users.rules`, so they can be
// shown in the UI language instead of the backend's English.
const RULE_MESSAGES: Record<string, string> = {
  "A user with this email already exists.": "duplicateEmail",
  "This role can't be assigned here.": "roleNotAllowed",
  "You can't change your own role.": "ownRole",
  "You can't deactivate your own account.": "ownAccount",
  "This user is already inactive.": "alreadyInactive",
  "This user is already active.": "alreadyActive",
  "Activate this user before resetting their password.": "activateFirst",
  "You can't reset your own password here.": "ownPassword",
  // The acting admin lost the school_admin role (or was deactivated) mid-session.
  "You no longer have permission to do this.": "noPermission",
};

/** The `admin.users.rules` key for a backend business-rule message, if it's a known one. */
export function ruleMessageKey(detail: string): string | undefined {
  return Object.hasOwn(RULE_MESSAGES, detail) ? RULE_MESSAGES[detail] : undefined;
}

function firstMessage(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }
  return undefined;
}

/**
 * Splits a DRF error body into a form-level message and per-field messages:
 * `{"detail": msg}` → `form`, `{field: [msg, ...]}` → `fields[field] = msg`.
 * Bodies that aren't DRF errors (HTML error pages, empty bodies) give neither,
 * so the caller shows its own generic message.
 */
export function apiErrorToFieldErrors(err: ApiError): FormErrors {
  const result: FormErrors = { fields: {} };
  if (typeof err.data !== "object" || err.data === null || Array.isArray(err.data)) {
    return result;
  }
  for (const [key, value] of Object.entries(err.data)) {
    const message = firstMessage(value);
    if (message === undefined) {
      continue;
    }
    if (key === "detail" || key === "non_field_errors") {
      result.form ??= message;
    } else {
      result.fields[key] = message;
    }
  }
  return result;
}
