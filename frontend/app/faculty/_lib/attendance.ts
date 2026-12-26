export const ATTENDANCE_STATUSES = ["present", "late", "absent", "excused"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
/** Student ID -> status. A student without a key is not marked yet. */
export type Marks = Partial<Record<string, AttendanceStatus>>;

/** "Mark the rest present": only fills students who have no mark. */
export function markRest(marks: Marks, ids: readonly string[]): Marks {
  const next = { ...marks };
  for (const id of ids) {
    next[id] ??= "present";
  }
  return next;
}

export function countMarks(marks: Marks, ids: readonly string[]) {
  const counts = { present: 0, late: 0, absent: 0, excused: 0, left: 0 };
  for (const id of ids) {
    counts[marks[id] ?? "left"] += 1;
  }
  return counts;
}
