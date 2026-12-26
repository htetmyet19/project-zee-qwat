// The school's attendance rules, all in one place. They are demo assumptions:
// change them here once a school confirms its own. The percentages, the warning
// and the note on the page all follow.

import type { AttendanceRecord, AttendanceSummary } from "./types";

export interface AttendanceRules {
  /** Whole percentage. */
  minimumRate: number;
  /** Does a late day count as attended? */
  lateCounts: boolean;
  /** Does an excused day count as attended? */
  excusedCounts: boolean;
}

export const ATTENDANCE_RULES: AttendanceRules = {
  minimumRate: 75,
  lateCounts: true,
  excusedCounts: false,
};

export function summarizeAttendance(
  records: Pick<AttendanceRecord, "status">[],
  rules: AttendanceRules = ATTENDANCE_RULES,
): AttendanceSummary {
  const counts = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const { status } of records) {
    counts[status] += 1;
  }
  const total = records.length;
  const attended =
    counts.present + (rules.lateCounts ? counts.late : 0) + (rules.excusedCounts ? counts.excused : 0);
  // Rounded down, so 74.6% never shows as "75%" beside a warning.
  const rate = total === 0 ? null : Math.floor((attended * 100) / total);
  return {
    ...counts,
    total,
    attended,
    rate,
    minimumRate: rules.minimumRate,
    belowMinimum: rate !== null && rate < rules.minimumRate,
  };
}
