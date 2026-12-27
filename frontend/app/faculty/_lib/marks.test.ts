import { describe, expect, it } from "vitest";

import { checkRows, gradeFor, parseMark } from "./marks";

const rules = { max_mark: 50, decimal_places: 0 };

describe("parseMark", () => {
  it("accepts zero, the maximum and Myanmar digits", () => {
    expect(parseMark("0", rules)).toEqual({ value: 0 });
    expect(parseMark(" ၅၀ ", rules)).toEqual({ value: 50 });
  });

  it("explains what is wrong", () => {
    expect(parseMark("", rules)).toEqual({ error: "required" });
    expect(parseMark("51", rules)).toEqual({ error: "above_maximum" });
    for (const bad of ["-1", "4a", "1e1", "7.5", "."]) {
      expect(parseMark(bad, rules), bad).toEqual({ error: "invalid_number" });
    }
  });

  it("allows decimals only when the exam does", () => {
    expect(parseMark("7.5", { max_mark: 40, decimal_places: 1 })).toEqual({ value: 7.5 });
    expect(parseMark("7.55", { max_mark: 40, decimal_places: 1 })).toEqual({ error: "invalid_number" });
  });
});

describe("checkRows", () => {
  const rows = [
    { id: "a", mark: "42", absent: false },
    { id: "b", mark: "", absent: false },
    { id: "c", mark: "", absent: true },
    { id: "d", mark: "60", absent: false },
  ];

  it("lets a draft have blanks but not mistakes", () => {
    expect(checkRows(rows, rules, false)).toEqual({ d: "above_maximum" });
  });

  it("needs a mark or an absence for everyone before submitting", () => {
    expect(checkRows(rows, rules, true)).toEqual({ b: "required", d: "above_maximum" });
  });
});

describe("gradeFor", () => {
  const paper = {
    max_mark: 40,
    grade_bands: [
      { label: "A", min_percent: 80 },
      { label: "E", min_percent: 0 },
    ],
  };

  it("uses the exam's own bands and maximum", () => {
    expect(gradeFor(32, paper)).toBe("A");
    expect(gradeFor(31, paper)).toBe("E");
    expect(gradeFor(10, { ...paper, grade_bands: [] })).toBeNull();
  });
});
