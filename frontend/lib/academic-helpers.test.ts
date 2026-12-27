import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import en from "@/messages/en.json";
import type { CurriculumEntry, TeachingAssignment } from "@/types/api";

import {
  academicMessageKey,
  allocationRows,
  defaultEnrolmentStart,
  defaultLeaveDate,
  defaultYearId,
  listQueryString,
  localName,
  setupStep,
  toggleId,
  usedByEntries,
} from "./academic-helpers";

const y = (id: number, start_date: string, is_current = false) => ({
  id,
  name: `Y${id}`,
  name_my: "",
  start_date,
  end_date: "2099-01-01",
  is_current,
});

describe("defaultYearId", () => {
  it("picks the current year, else the latest start date, else nothing", () => {
    expect(defaultYearId([y(1, "2025-06-01"), y(2, "2026-06-01")])).toBe(2);
    expect(defaultYearId([y(1, "2025-06-01", true), y(2, "2026-06-01")])).toBe(1);
    expect(defaultYearId([])).toBeUndefined();
  });
});

describe("setupStep", () => {
  const all = { years: 1, grades: 1, sections: 1, subjects: 1, curriculum: 1 };

  it("is the first missing step, in set-up order", () => {
    expect(setupStep({ ...all, years: 0, grades: 0 })).toBe("year");
    expect(setupStep({ ...all, sections: 0 })).toBe("section");
    expect(setupStep({ ...all, curriculum: 0 })).toBe("curriculum");
  });

  it("is null once everything is set up", () => {
    expect(setupStep(all)).toBeNull();
  });
});

describe("academicMessageKey", () => {
  it("maps the contract's exact messages to their keys", () => {
    expect(academicMessageKey("You can't delete the current academic year.")).toBe("deleteCurrentYear");
    expect(academicMessageKey("This student is already enrolled in this year.")).toBe("alreadyEnrolled");
    expect(academicMessageKey("This term overlaps another term in this year.")).toBe("termOverlap");
    expect(academicMessageKey("Dates must be inside the academic year.")).toBe("outsideYear");
  });

  it("maps every translated message back from its English text", () => {
    const messages = en.admin.academics.messages as Record<string, string>;
    expect(Object.keys(messages)).toHaveLength(24);
    for (const [key, english] of Object.entries(messages)) {
      expect(academicMessageKey(english), english).toBe(key);
    }
  });

  it("returns undefined for anything else", () => {
    expect(academicMessageKey("Something else.")).toBeUndefined();
    expect(academicMessageKey("toString")).toBeUndefined();
  });
});

describe("usedByEntries", () => {
  it("lists the known models in contract order", () => {
    expect(usedByEntries(new ApiError(400, { detail: "x", used_by: { enrollment: 20, section: 2 } }))).toEqual([
      { key: "section", count: 2 },
      { key: "enrollment", count: 20 },
    ]);
    expect(usedByEntries(new ApiError(400, { detail: "x", used_by: { section: 2, term: 3 } }))).toEqual([
      { key: "term", count: 3 },
      { key: "section", count: 2 },
    ]);
  });

  it("appends unknown models after the known ones, in the order received", () => {
    expect(usedByEntries(new ApiError(400, { detail: "x", used_by: { examresult: 4, term: 1 } }))).toEqual([
      { key: "term", count: 1 },
      { key: "examresult", count: 4 },
    ]);
    expect(usedByEntries(new ApiError(400, { detail: "x", used_by: { zfee: 1, homework: 2, section: 3 } }))).toEqual([
      { key: "section", count: 3 },
      { key: "zfee", count: 1 },
      { key: "homework", count: 2 },
    ]);
  });

  it("is null for anything that isn't a 400 with used_by", () => {
    expect(usedByEntries(new ApiError(400, { detail: "x" }))).toBeNull();
    expect(usedByEntries(new ApiError(403, { detail: "x", used_by: { section: 1 } }))).toBeNull();
    expect(usedByEntries(new ApiError(400, "<html>"))).toBeNull();
    expect(usedByEntries(new Error("network"))).toBeNull();
    expect(usedByEntries(undefined)).toBeNull();
  });
});

describe("allocationRows", () => {
  const cur: CurriculumEntry[] = [
    { id: 1, academic_year: 9, grade: 5, subject: 40, subject_name: "English", subject_name_my: "အင်္ဂလိပ်စာ" },
    { id: 2, academic_year: 9, grade: 5, subject: 50, subject_name: "Mathematics", subject_name_my: "သင်္ချာ" },
  ];
  const maths: TeachingAssignment = {
    id: 7,
    academic_year: 9,
    section: 3,
    subject: 50,
    teacher: 11,
    section_name: "Grade 5 A",
    section_name_my: "ပဉ္စမတန်း A",
    subject_name: "Mathematics",
    subject_name_my: "သင်္ချာ",
    teacher_name: "U Min Thu",
    teacher_is_active: true,
  };

  it("gives one row per curriculum subject, in curriculum order, with its assignment if any", () => {
    expect(allocationRows(cur, [maths])).toEqual([
      { subject: 40, subject_name: "English", subject_name_my: "အင်္ဂလိပ်စာ", assignment: null },
      { subject: 50, subject_name: "Mathematics", subject_name_my: "သင်္ချာ", assignment: maths },
    ]);
  });
});

describe("localName", () => {
  it("shows the Burmese name in Burmese when it isn't blank, else the English one", () => {
    expect(localName("Grade 5", "ပဉ္စမတန်း", "my")).toBe("ပဉ္စမတန်း");
    expect(localName("Grade 5", " ", "my")).toBe("Grade 5");
    expect(localName("Grade 5", null, "my")).toBe("Grade 5");
    expect(localName("Grade 5", undefined, "my")).toBe("Grade 5");
    expect(localName("Grade 5", "ပဉ္စမတန်း", "en")).toBe("Grade 5");
  });
});

describe("defaultEnrolmentStart", () => {
  const yr = { start_date: "2026-06-01", end_date: "2027-03-31" };

  it("is today inside the year, otherwise the year's start", () => {
    expect(defaultEnrolmentStart(yr, "2026-11-02")).toBe("2026-11-02");
    expect(defaultEnrolmentStart(yr, "2026-05-20")).toBe("2026-06-01");
    expect(defaultEnrolmentStart(yr, "2027-04-01")).toBe("2026-06-01");
    expect(defaultEnrolmentStart(yr, "2027-03-31")).toBe("2027-03-31");
    expect(defaultEnrolmentStart(yr, "2026-06-01")).toBe("2026-06-01");
  });
});

describe("defaultLeaveDate", () => {
  const yr = { start_date: "2026-06-01", end_date: "2027-03-31" };

  it("keeps a stored leaving date", () => {
    expect(defaultLeaveDate({ start_date: "2026-06-01", end_date: "2027-01-15" }, yr, "2026-11-02")).toBe("2027-01-15");
  });

  it("is today, clamped between the enrolment start and the year end", () => {
    expect(defaultLeaveDate({ start_date: "2090-07-01", end_date: null }, { end_date: "2091-03-31" }, "2026-12-27")).toBe(
      "2090-07-01",
    );
    expect(defaultLeaveDate({ start_date: "2026-06-01", end_date: null }, yr, "2027-05-01")).toBe("2027-03-31");
    expect(defaultLeaveDate({ start_date: "2026-06-01", end_date: null }, yr, "2026-11-02")).toBe("2026-11-02");
  });
});

describe("toggleId", () => {
  it("adds or removes an id and keeps the ids sorted", () => {
    expect(toggleId([5, 2], 3)).toEqual([2, 3, 5]);
    expect(toggleId([2, 3, 5], 3)).toEqual([2, 5]);
  });
});

describe("listQueryString", () => {
  it("drops empty values and page 1, trims text and keeps insertion order", () => {
    expect(listQueryString({ academic_year: 3, grade: undefined, search: " Aye ", page: 1 })).toBe("?academic_year=3&search=Aye");
    expect(listQueryString({ search: "  ", status: "" })).toBe("");
    expect(listQueryString({ page: 2 })).toBe("?page=2");
    expect(listQueryString({})).toBe("");
  });
});
