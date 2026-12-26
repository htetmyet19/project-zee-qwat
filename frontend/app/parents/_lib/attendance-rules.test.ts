import { describe, expect, it } from "vitest";

import { ATTENDANCE_RULES, summarizeAttendance } from "./attendance-rules";
import type { AttendanceStatus } from "./types";

function days(counts: Partial<Record<AttendanceStatus, number>>) {
  return Object.entries(counts).flatMap(([status, count]) =>
    Array.from({ length: count }, () => ({ status: status as AttendanceStatus })),
  );
}

describe("attendance rules", () => {
  it("are the ones agreed for the demo", () => {
    expect(ATTENDANCE_RULES).toEqual({ minimumRate: 75, lateCounts: true, excusedCounts: false });
  });

  it("counts late but not excused days as attended", () => {
    expect(summarizeAttendance(days({ present: 7, late: 1, absent: 1, excused: 1 }))).toMatchObject({
      attended: 8,
      total: 10,
      rate: 80,
      belowMinimum: false,
    });
  });

  it("is below the minimum only under 75%, and never shows 75% while below it", () => {
    expect(summarizeAttendance(days({ present: 15, absent: 5 }))).toMatchObject({ rate: 75, belowMinimum: false });
    // 74.6%: rounding up would show 75% next to the warning.
    expect(summarizeAttendance(days({ present: 47, absent: 16 }))).toMatchObject({ rate: 74, belowMinimum: true });
  });

  it("follows the rules when they change", () => {
    const records = days({ present: 6, late: 2, excused: 2 });
    expect(summarizeAttendance(records, { minimumRate: 85, lateCounts: true, excusedCounts: true })).toMatchObject({
      rate: 100,
      minimumRate: 85,
      belowMinimum: false,
    });
    expect(summarizeAttendance(records, { minimumRate: 85, lateCounts: false, excusedCounts: false })).toMatchObject({
      rate: 60,
      belowMinimum: true,
    });
  });

  it("has no rate and no warning without records", () => {
    expect(summarizeAttendance([])).toMatchObject({ total: 0, rate: null, belowMinimum: false });
  });
});
