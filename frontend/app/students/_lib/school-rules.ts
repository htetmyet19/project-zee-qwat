// Myanmar high school rules (Grades 10 to 12). Kept in one place because a
// school, or the Ministry in a new year, may set them differently. When Admin
// or Faculty publishes these settings, read them from there instead.

import type { AttendanceDay, AttendanceStatus, SubjectId, SubjectMark } from "./types";

export const FULL_MARK = 100;
/** Needed in every subject: failing one subject fails the whole exam. */
export const PASS_MARK = 40;
/** Distinction (ဂုဏ်ထူး). */
export const DISTINCTION_MARK = 75;
export const HIGHER_DISTINCTION_MARK = 80;
const HIGHER_DISTINCTION: readonly SubjectId[] = ["mathematics", "physics", "chemistry"];

/** Percent of school days a student must attend to sit the final exam. */
export const MINIMUM_ATTENDANCE = 75;

export type MarkOutcome = "distinction" | "pass" | "below";

export function outcomeOf({ subject, mark }: SubjectMark): MarkOutcome {
  if (mark < PASS_MARK) {
    return "below";
  }
  const distinction = HIGHER_DISTINCTION.includes(subject) ? HIGHER_DISTINCTION_MARK : DISTINCTION_MARK;
  return mark >= distinction ? "distinction" : "pass";
}

export function summarizeMarks(marks: SubjectMark[]) {
  const outcomes = marks.map(outcomeOf);
  return {
    total: marks.reduce((sum, { mark }) => sum + mark, 0),
    fullTotal: marks.length * FULL_MARK,
    below: outcomes.filter((outcome) => outcome === "below").length,
    distinctions: outcomes.filter((outcome) => outcome === "distinction").length,
  };
}

/**
 * Late counts as at school; a day of leave does not. Rounded down, so 74.9 is
 * never shown as 75. The Parents module counts the same way.
 */
export function summarizeAttendance(days: AttendanceDay[]) {
  const counts: Record<AttendanceStatus, number> = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const { status } of days) {
    counts[status] += 1;
  }
  const attended = counts.present + counts.late;
  const percent = days.length === 0 ? null : Math.floor((attended * 100) / days.length);
  return { counts, attended, percent, belowMinimum: percent !== null && percent < MINIMUM_ATTENDANCE };
}
