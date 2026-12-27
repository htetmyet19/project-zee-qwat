// Pure helpers shared by the academic setup and student pages: picking a year,
// the set-up checklist, translating the API's messages, blocked-delete details,
// the Burmese display rule and default dates.

import { filtersQueryString, type UrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api";
import type { AcademicYear, CurriculumEntry, TeachingAssignment } from "@/types/api";

/** The year a screen opens on: the current year, else the latest start date, else none. */
export function defaultYearId(years: AcademicYear[]): number | undefined {
  const current = years.find((year) => year.is_current);
  if (current) {
    return current.id;
  }
  let latest: AcademicYear | undefined;
  for (const year of years) {
    if (!latest || year.start_date > latest.start_date) {
      latest = year;
    }
  }
  return latest?.id;
}

export type SetupStep = "year" | "grade" | "section" | "subject" | "curriculum";

/** The first set-up step with nothing in it yet, in set-up order; null once all are done. */
export function setupStep(counts: {
  years: number;
  grades: number;
  sections: number;
  subjects: number;
  curriculum: number;
}): SetupStep | null {
  if (counts.years === 0) return "year";
  if (counts.grades === 0) return "grade";
  if (counts.sections === 0) return "section";
  if (counts.subjects === 0) return "subject";
  if (counts.curriculum === 0) return "curriculum";
  return null;
}

// The API contract's exact messages, mapped to keys under
// `admin.academics.messages`, so they show in the UI language.
const MESSAGE_KEYS: Record<string, string> = {
  "An academic year with this name already exists.": "yearNameTaken",
  "End date must be after the start date.": "endBeforeStart",
  "Some terms or enrolments fall outside these dates. Change them first.": "yearDatesExcludeRecords",
  "Dates must be inside the academic year.": "outsideYear",
  "This year already has a term with this name.": "termNameTaken",
  "This term overlaps another term in this year.": "termOverlap",
  "The leaving date can't be before the start date.": "leftBeforeStart",
  "You can't delete the current academic year.": "deleteCurrentYear",
  "A grade with this name already exists.": "gradeNameTaken",
  "This grade already has a section with this name in this year.": "sectionNameTaken",
  "A subject with this name already exists.": "subjectNameTaken",
  "A subject with this code already exists.": "subjectCodeTaken",
  "Remove the teacher assignments for the removed subjects first.": "curriculumHasTeachers",
  "This subject isn't in this grade's curriculum for this year.": "notInCurriculum",
  "This subject already has a teacher in this section.": "subjectHasTeacher",
  "A student with this admission number already exists.": "admissionNoTaken",
  "Date of birth can't be in the future.": "dobInFuture",
  "This account is already linked to another student.": "accountTaken",
  "Unlink the current account first.": "unlinkFirst",
  "This student has no linked account.": "noAccount",
  "This student is already enrolled in this year.": "alreadyEnrolled",
  "This roll number is already used in this section.": "rollNoTaken",
  "Choose a section in the same academic year.": "sectionOtherYear",
  "Activate this student before enrolling them.": "studentInactive",
};

/** The `admin.academics.messages` key for one of the contract's messages, if it's a known one. */
export function academicMessageKey(message: string): string | undefined {
  return Object.hasOwn(MESSAGE_KEYS, message) ? MESSAGE_KEYS[message] : undefined;
}

/** The models a blocked delete can name, in the order the API lists them (`admin.academics.usedBy.*`). */
const USED_BY_ORDER = ["term", "section", "curriculumentry", "teachingassignment", "enrollment"];

/**
 * What still uses a record whose delete was blocked (`400 {"detail", "used_by"}`):
 * the known models in contract order, then any other model (a later module's)
 * in the order received, which callers show as its raw key. Null for any other error.
 */
export function usedByEntries(err: unknown): { key: string; count: number }[] | null {
  if (!(err instanceof ApiError) || err.status !== 400) {
    return null;
  }
  const data = err.data;
  if (typeof data !== "object" || data === null || !("used_by" in data)) {
    return null;
  }
  const usedBy = data.used_by;
  if (typeof usedBy !== "object" || usedBy === null || Array.isArray(usedBy)) {
    return null;
  }
  const entries = Object.entries(usedBy as Record<string, number>).map(([key, count]) => ({ key, count }));
  const known = USED_BY_ORDER.flatMap((key) => entries.filter((entry) => entry.key === key));
  const others = entries.filter((entry) => !USED_BY_ORDER.includes(entry.key));
  return [...known, ...others];
}

/**
 * The display rule for names: the Burmese one when the UI language is Burmese
 * and it isn't blank, otherwise the English one. Call it with useLocale():
 * `localName(grade.name, grade.name_my, locale)`.
 */
export function localName(en: string, my: string | null | undefined, locale: string): string {
  return locale === "my" && my && my.trim() !== "" ? my : en;
}

/**
 * The enrolment start date the form suggests (the API's own default): today
 * when it's inside the year, otherwise the year's start. `today` is the
 * browser's date as `YYYY-MM-DD`: `new Date().toLocaleDateString("en-CA")`.
 */
export function defaultEnrolmentStart(year: { start_date: string; end_date: string }, today: string): string {
  return year.start_date <= today && today <= year.end_date ? today : year.start_date;
}

/**
 * The leaving date the "Mark as left" form suggests: the stored one if set,
 * otherwise today kept between the enrolment's start and the year's end, so
 * the suggestion always passes the API's checks.
 */
export function defaultLeaveDate(
  enrollment: { start_date: string; end_date: string | null },
  year: { end_date: string },
  today: string,
): string {
  if (enrollment.end_date) {
    return enrollment.end_date;
  }
  if (today < enrollment.start_date) {
    return enrollment.start_date;
  }
  return today > year.end_date ? year.end_date : today;
}

export interface AllocationRow {
  subject: number;
  subject_name: string;
  subject_name_my: string;
  assignment: TeachingAssignment | null;
}

/** One row per subject of a section's curriculum, in curriculum order, with its teacher assignment if any. */
export function allocationRows(curriculum: CurriculumEntry[], assignments: TeachingAssignment[]): AllocationRow[] {
  return curriculum.map((entry) => ({
    subject: entry.subject,
    subject_name: entry.subject_name,
    subject_name_my: entry.subject_name_my,
    assignment: assignments.find((assignment) => assignment.subject === entry.subject) ?? null,
  }));
}

/** Adds `id` if it's missing, removes it if it's there; returns the ids sorted ascending. */
export function toggleId(ids: number[], id: number): number[] {
  const next = ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
  return next.sort((a, b) => a - b);
}

/**
 * `?academic_year=3&search=Aye` for a list request: undefined and blank values
 * and page 1 left out, text trimmed, keys in the order given.
 */
export function listQueryString(params: Record<string, string | number | undefined>): string {
  const defined = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined));
  // filtersQueryString would write an undefined value as the text "undefined".
  return filtersQueryString(defined as UrlFilters);
}
