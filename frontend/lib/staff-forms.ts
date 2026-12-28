// Validation for the staff record form and the Day sheet's note. Limits mirror
// the API contract (docs/superpowers/plans/2026-12-28-faculty-management.md);
// rules that need other records (unique staff code, attendance marks, closed
// months) are the server's.

import { z } from "zod";

import { toWesternDigits } from "@/lib/staff-helpers";

// Error messages are keys under `admin.staff.errors` in messages/*.json; show
// them with staffMessageText (lib/staff-helpers.ts).

/** Required text: trimmed, 1 to `max` characters. */
function requiredText(max: number) {
  return z.string("required").trim().min(1, "required").max(max, "tooLong");
}

/** Optional text: trimmed, at most `max` characters, `""` when left out. */
function optionalText(max: number) {
  return z.string().trim().max(max, "tooLong").default("");
}

const isoDate = () => z.iso.date("invalidDate");

// The API's phone rule, with [0-9] (not \d) as on the server.
const PHONE_PATTERN = /^(?=.*[0-9])[0-9+\- ]+$/;

export const STAFF_TYPES = ["teaching", "non_teaching"] as const;

export const staffSchema = z
  .object({
    staff_code: requiredText(20),
    full_name: requiredText(150),
    name_my: optionalText(150),
    position: requiredText(100),
    position_my: optionalText(150),
    staff_type: z.enum(STAFF_TYPES, "required"),
    joined_on: isoDate(),
    // Blank means "still works here", sent as null.
    left_on: z
      .union([isoDate(), z.literal(""), z.null()], "invalidDate")
      .optional()
      .transform((date) => date || null),
    // Burmese digits are read as Western ones before the checks, so `၀၉ ၄၅၀` is sent as `09 450`.
    phone: z
      .string("required")
      .transform(toWesternDigits)
      .pipe(z.string().trim().min(1, "required").max(30, "tooLong").regex(PHONE_PATTERN, "phone")),
    email: z.union([z.literal(""), z.email("email")], "email").default(""),
    address: optionalText(300),
    is_active: z.boolean().default(true),
    user: z.number().int().positive().nullable().default(null),
  })
  .refine((value) => !value.left_on || value.left_on >= value.joined_on, {
    path: ["left_on"],
    error: "leftBeforeJoined",
  });

/** The Day sheet's note: trimmed, at most 200 characters. */
export const noteSchema = z.string().trim().max(200, "noteTooLong");

export type StaffFormInput = z.input<typeof staffSchema>;
export type StaffFormValues = z.output<typeof staffSchema>;
