import { describe, expect, it } from "vitest";

import { countMarks, markRest, type Marks } from "./attendance";

const ids = ["a", "b", "c"];

describe("markRest", () => {
  it("fills only students without a mark", () => {
    const marks: Marks = { a: "late" };
    expect(markRest(marks, ids)).toEqual({ a: "late", b: "present", c: "present" });
    expect(marks).toEqual({ a: "late" }); // the draft itself is not mutated
  });
});

describe("countMarks", () => {
  it("counts each status and what is left", () => {
    expect(countMarks({ a: "late", b: "absent" }, ids)).toEqual({
      present: 0,
      late: 1,
      absent: 1,
      excused: 0,
      left: 1,
    });
  });

  it("ignores marks of students who are not on this roster", () => {
    expect(countMarks({ gone: "present" }, ids).left).toBe(3);
  });
});
