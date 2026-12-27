import { describe, expect, it } from "vitest";

import {
  enrollmentSchema,
  gradeSchema,
  leaveSchema,
  sectionSchema,
  studentSchema,
  subjectSchema,
  termSchema,
  yearSchema,
} from "./academic-forms";

const YEAR = { name: "2026–2027", start_date: "2026-06-01", end_date: "2027-03-31" };
const TERM = { name: "Term 1", start_date: "2026-06-01", end_date: "2026-09-30" };
const STUDENT = { admission_no: "DPS-0001", full_name: "Aung Myat", date_of_birth: "2016-04-12", gender: "male" };

describe("yearSchema", () => {
  it("accepts a year and defaults the Burmese name to blank", () => {
    expect(yearSchema.safeParse(YEAR).success).toBe(true);
    expect(yearSchema.parse(YEAR).name_my).toBe("");
  });

  it("needs the end date after the start date, reported on end_date", () => {
    const backwards = yearSchema.safeParse({ ...YEAR, start_date: "2027-03-31", end_date: "2026-06-01" });
    expect(backwards.error?.issues[0]).toMatchObject({ path: ["end_date"], message: "endBeforeStart" });
    const sameDay = yearSchema.safeParse({ ...YEAR, end_date: YEAR.start_date });
    expect(sameDay.error?.issues[0]).toMatchObject({ path: ["end_date"], message: "endBeforeStart" });
  });

  it("uses message keys for a blank or long name and bad dates", () => {
    expect(yearSchema.safeParse({ ...YEAR, name: " " }).error?.issues[0].message).toBe("required");
    expect(yearSchema.safeParse({ ...YEAR, name: "x".repeat(21) }).error?.issues[0].message).toBe("tooLong");
    expect(yearSchema.safeParse({ ...YEAR, name_my: "x".repeat(41) }).error?.issues[0].message).toBe("tooLong");
    expect(yearSchema.safeParse({ ...YEAR, start_date: "2026-13-01" }).error?.issues[0].message).toBe("invalidDate");
  });
});

describe("termSchema", () => {
  it("accepts a term and defaults the Burmese name to blank", () => {
    expect(termSchema.parse(TERM)).toEqual({ ...TERM, name_my: "" });
  });

  it("needs the end date after the start date", () => {
    expect(termSchema.safeParse({ ...TERM, end_date: "2026-06-01" }).error?.issues[0]).toMatchObject({
      path: ["end_date"],
      message: "endBeforeStart",
    });
  });

  it("enforces the contract's lengths", () => {
    expect(termSchema.safeParse({ ...TERM, name: "x".repeat(51) }).error?.issues[0].message).toBe("tooLong");
    expect(termSchema.safeParse({ ...TERM, name_my: "x".repeat(101) }).error?.issues[0].message).toBe("tooLong");
  });
});

describe("gradeSchema", () => {
  it("trims the Burmese name", () => {
    expect(gradeSchema.parse({ name: "KG", order: 0, name_my: " သူငယ်တန်း " }).name_my).toBe("သူငယ်တန်း");
  });

  it("takes a whole-number order from 0 to 999", () => {
    expect(gradeSchema.safeParse({ name: "KG", order: 999 }).success).toBe(true);
    expect(gradeSchema.safeParse({ name: "KG", order: 1000 }).success).toBe(false);
    expect(gradeSchema.safeParse({ name: "KG", order: -1 }).error?.issues[0].message).toBe("invalidNumber");
    expect(gradeSchema.safeParse({ name: "KG", order: 1.5 }).error?.issues[0].message).toBe("invalidNumber");
  });
});

describe("sectionSchema", () => {
  it("defaults the room and Burmese name to blank", () => {
    const parsed = sectionSchema.parse({ name: "A", grade: 5, class_teacher: null });
    expect(parsed.room).toBe("");
    expect(parsed.name_my).toBe("");
  });

  it("limits the room to 30 characters", () => {
    expect(sectionSchema.safeParse({ name: "A", grade: 5, class_teacher: null, room: "x".repeat(30) }).success).toBe(true);
    expect(sectionSchema.safeParse({ name: "A", grade: 5, class_teacher: null, room: "x".repeat(31) }).success).toBe(false);
  });

  it("needs a grade and takes a class teacher id or null", () => {
    expect(sectionSchema.safeParse({ name: "A", grade: 0, class_teacher: null }).success).toBe(false);
    expect(sectionSchema.safeParse({ name: "A", grade: 5, class_teacher: 11 }).success).toBe(true);
  });
});

describe("subjectSchema", () => {
  it("defaults the Burmese name and code to blank", () => {
    expect(subjectSchema.parse({ name: "Art" })).toEqual({ name: "Art", name_my: "", code: "" });
  });

  it("limits the code to 20 characters", () => {
    expect(subjectSchema.safeParse({ name: "Art", code: "x".repeat(21) }).error?.issues[0].message).toBe("tooLong");
  });
});

describe("studentSchema", () => {
  it("accepts the minimum and defaults to active", () => {
    expect(studentSchema.safeParse(STUDENT).success).toBe(true);
    expect(studentSchema.parse(STUDENT).is_active).toBe(true);
  });

  it("refuses a date of birth in the future", () => {
    expect(studentSchema.safeParse({ ...STUDENT, date_of_birth: "2999-01-01" }).error?.issues[0].message).toBe("dobInFuture");
  });

  it("takes only the three genders", () => {
    expect(studentSchema.safeParse({ ...STUDENT, gender: "x" }).success).toBe(false);
  });

  it("turns a blank or missing admission date into null and checks a given one", () => {
    expect(studentSchema.parse({ ...STUDENT, admission_date: "" }).admission_date).toBeNull();
    expect(studentSchema.parse(STUDENT).admission_date).toBeNull();
    expect(studentSchema.parse({ ...STUDENT, admission_date: "2026-05-20" }).admission_date).toBe("2026-05-20");
    expect(studentSchema.safeParse({ ...STUDENT, admission_date: "20-05-2026" }).error?.issues[0].message).toBe("invalidDate");
  });
});

describe("enrollmentSchema", () => {
  it("needs a section and a start date; the roll number is optional", () => {
    expect(enrollmentSchema.safeParse({ section: 3, start_date: "2026-06-01" }).success).toBe(true);
    expect(enrollmentSchema.safeParse({ section: 3, start_date: "2026-06-01", roll_no: null }).success).toBe(true);
    expect(enrollmentSchema.safeParse({ section: 3, start_date: "" }).error?.issues[0].message).toBe("invalidDate");
  });

  it("takes a roll number from 1 to 32767", () => {
    expect(enrollmentSchema.safeParse({ section: 3, start_date: "2026-06-01", roll_no: 0 }).error?.issues[0].message).toBe(
      "invalidNumber",
    );
    expect(enrollmentSchema.safeParse({ section: 3, start_date: "2026-06-01", roll_no: 32767 }).success).toBe(true);
    expect(enrollmentSchema.safeParse({ section: 3, start_date: "2026-06-01", roll_no: 32768 }).success).toBe(false);
  });
});

describe("leaveSchema", () => {
  it("needs a leaving date", () => {
    expect(leaveSchema.safeParse({ end_date: "2027-01-15" }).success).toBe(true);
    expect(leaveSchema.safeParse({ end_date: "" }).success).toBe(false);
  });
});
