// The school settings page's two forms (profile and rules): their validation,
// which mirrors the API contract in
// docs/superpowers/plans/2026-12-28-school-settings.md, and how API errors land
// on them.

import { z } from "zod";

import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";

// Error messages are keys under `admin.schoolSettings.errors` in messages/*.json,
// so the forms show them in the UI language: t(`errors.${message}`).

/** The fields the profile card edits and sends. */
export const PROFILE_FIELDS = ["name", "name_my", "address_en", "address_my", "phone", "email"] as const;

/** The fields the rules card edits and sends. */
export const RULES_FIELDS = ["attendance_mode", "school_week"] as const;

export type SettingsField = (typeof PROFILE_FIELDS)[number] | (typeof RULES_FIELDS)[number];

/** Optional text: trimmed, at most `max` characters. */
function optionalText(max: number) {
  return z.string().trim().max(max, "tooLong");
}

export const profileSchema = z.object({
  name: z.string().trim().min(1, "required").max(200, "tooLong"),
  name_my: optionalText(200),
  address_en: optionalText(250),
  address_my: optionalText(250),
  phone: optionalText(40),
  // Stored in lower case, like the API, so " Office@Demo.TEST " is no change.
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "tooLong")
    .refine((value) => value === "" || z.email().safeParse(value).success, "invalidEmail"),
});

export const rulesSchema = z.object({
  attendance_mode: z.enum(["day", "period"]),
  school_week: z.enum(["mon_fri", "mon_sat"]),
});

/** The API's own messages that have a translation under `admin.schoolSettings.errors`. */
export const SETTINGS_MESSAGE_KEYS = ["periodLocked"] as const;

export type SettingsMessageKey = (typeof SETTINGS_MESSAGE_KEYS)[number];

export function isSettingsMessageKey(value: string): value is SettingsMessageKey {
  return (SETTINGS_MESSAGE_KEYS as readonly string[]).includes(value);
}

// The exact messages from backend/apps/schools (the HTTP contract). DRF's own
// messages ("Ensure this field has no more than N characters.") aren't here:
// they show as the server sent them.
const SETTINGS_MESSAGES: Record<string, SettingsMessageKey> = {
  "Per-period attendance needs the timetable, which isn't built yet.": "periodLocked",
};

/** The `admin.schoolSettings.errors` key for an API message, if it's a known one. */
export function settingsMessageKey(message: string): SettingsMessageKey | undefined {
  return Object.hasOwn(SETTINGS_MESSAGES, message) ? SETTINGS_MESSAGES[message] : undefined;
}

export interface SettingsFormErrors {
  /** The first message for each of the card's own fields. */
  fields: Partial<Record<SettingsField, string>>;
  /** A message for the whole card: `detail`, `non_field_errors`, or another card's or an unknown field. */
  form?: string;
}

/**
 * Where a failed save's errors go on one card. A field in `fields` gets its
 * message; anything else becomes the card's `form` message (the first one
 * wins). A known API message is replaced by its key (`"periodLocked"`); other
 * messages stay as the server sent them. A body that isn't a DRF error, or an
 * error that isn't an `ApiError`, gives neither, so the card shows
 * `errors.saveFailed`.
 */
export function settingsFormErrors(err: unknown, fields: readonly SettingsField[]): SettingsFormErrors {
  const result: SettingsFormErrors = { fields: {} };
  if (!(err instanceof ApiError)) {
    return result;
  }
  const own: readonly string[] = fields;
  const parsed = apiErrorToFieldErrors(err);
  const translate = (message: string) => settingsMessageKey(message) ?? message;
  if (parsed.form !== undefined) {
    result.form = translate(parsed.form);
  }
  for (const [key, message] of Object.entries(parsed.fields)) {
    if (own.includes(key)) {
      result.fields[key as SettingsField] = translate(message);
    } else {
      result.form ??= translate(message);
    }
  }
  return result;
}
