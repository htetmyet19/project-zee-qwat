// Validation for the academic setup and student record forms. Limits mirror the
// API contract (docs/superpowers/plans/2026-12-27-academic-setup.md); rules that
// need other records (inside the year, overlaps, uniqueness) are the server's.

import { z } from "zod";

// Error messages are keys under `admin.academics.errors` in messages/*.json,
// so the forms show them in the UI language: t(`errors.${message}`).

/** Required text: trimmed, 1 to `max` characters. */
function requiredText(max: number) {
  return z.string("required").trim().min(1, "required").max(max, "tooLong");
}

/** Optional text: trimmed, at most `max` characters, `""` when left out. */
function optionalText(max: number) {
  return z.string().trim().max(max, "tooLong").default("");
}

const isoDate = () => z.iso.date("invalidDate");

/** A positive whole-number id, e.g. a chosen grade or section. */
const recordId = () => z.number("required").int("required").positive("required");

/** The date as `YYYY-MM-DD` in the browser's time zone. */
function localToday(): string {
  return new Date().toLocaleDateString("en-CA");
}

/** The end date must be after the start date (same day refused), reported on `end_date`. */
function endAfterStart(value: { start_date: string; end_date: string }): boolean {
  return value.end_date > value.start_date;
}

const END_AFTER_START = { path: ["end_date"], error: "endBeforeStart" };

export const yearSchema = z
  .object({
    name: requiredText(20),
    name_my: optionalText(40),
    start_date: isoDate(),
    end_date: isoDate(),
  })
  .refine(endAfterStart, END_AFTER_START);

/** "Inside the year" and "no overlap" are checked by the server only. */
export const termSchema = z
  .object({
    name: requiredText(50),
    name_my: optionalText(100),
    start_date: isoDate(),
    end_date: isoDate(),
  })
  .refine(endAfterStart, END_AFTER_START);

export const gradeSchema = z.object({
  name: requiredText(50),
  name_my: optionalText(100),
  order: z.number("invalidNumber").int("invalidNumber").min(0, "invalidNumber").max(999, "invalidNumber"),
});

export const sectionSchema = z.object({
  name: requiredText(20),
  name_my: optionalText(40),
  room: optionalText(30),
  grade: recordId(),
  class_teacher: recordId().nullable(),
});

export const subjectSchema = z.object({
  name: requiredText(100),
  name_my: optionalText(150),
  code: optionalText(20),
});

export const GENDERS = ["male", "female", "other"] as const;

export const studentSchema = z.object({
  admission_no: requiredText(30),
  full_name: requiredText(150),
  name_my: optionalText(150),
  date_of_birth: isoDate().refine((date) => date <= localToday(), "dobInFuture"),
  gender: z.enum(GENDERS, "required"),
  // Blank or left out means "not recorded", sent as null.
  admission_date: z
    .union([isoDate(), z.literal(""), z.null()], "invalidDate")
    .optional()
    .transform((date) => date || null),
  is_active: z.boolean().default(true),
});

export const enrollmentSchema = z.object({
  section: recordId(),
  roll_no: z
    .number("invalidNumber")
    .int("invalidNumber")
    .min(1, "invalidNumber")
    .max(32767, "invalidNumber")
    .nullable()
    .optional(),
  // The form pre-fills it with defaultEnrolmentStart (lib/academic-helpers.ts).
  start_date: isoDate(),
});

/** "Mark as left": the last day at school. The form pre-fills it with defaultLeaveDate. */
export const leaveSchema = z.object({
  end_date: isoDate(),
});

export type YearFormInput = z.input<typeof yearSchema>;
export type YearFormValues = z.output<typeof yearSchema>;
export type TermFormInput = z.input<typeof termSchema>;
export type TermFormValues = z.output<typeof termSchema>;
export type GradeFormInput = z.input<typeof gradeSchema>;
export type GradeFormValues = z.output<typeof gradeSchema>;
export type SectionFormInput = z.input<typeof sectionSchema>;
export type SectionFormValues = z.output<typeof sectionSchema>;
export type SubjectFormInput = z.input<typeof subjectSchema>;
export type SubjectFormValues = z.output<typeof subjectSchema>;
export type StudentFormInput = z.input<typeof studentSchema>;
export type StudentFormValues = z.output<typeof studentSchema>;
export type EnrollmentFormInput = z.input<typeof enrollmentSchema>;
export type EnrollmentFormValues = z.output<typeof enrollmentSchema>;
export type LeaveFormInput = z.input<typeof leaveSchema>;
export type LeaveFormValues = z.output<typeof leaveSchema>;
