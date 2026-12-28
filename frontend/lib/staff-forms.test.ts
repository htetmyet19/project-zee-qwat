import { describe, expect, it } from "vitest";

import { noteSchema, staffSchema } from "./staff-forms";

const valid = {
  staff_code: "S-001",
  full_name: "U Aung Naing",
  position: "Driver",
  staff_type: "non_teaching",
  joined_on: "2024-06-03",
  left_on: "",
  phone: "09 400 000 011",
};

describe("staffSchema", () => {
  it("fills the defaults and sends a blank leaving date as null", () => {
    expect(staffSchema.parse(valid)).toEqual({
      ...valid,
      name_my: "",
      position_my: "",
      left_on: null,
      email: "",
      address: "",
      is_active: true,
      user: null,
    });
  });

  it("reads Burmese digits in the phone and checks its characters", () => {
    expect(staffSchema.parse({ ...valid, phone: " ၀၉-၄၅၀ ၁၂၃ " }).phone).toBe("09-450 123");
    expect(staffSchema.safeParse({ ...valid, phone: "09 abc" }).error?.issues[0].message).toBe("phone");
    expect(staffSchema.safeParse({ ...valid, phone: "+-" }).error?.issues[0].message).toBe("phone");
    expect(staffSchema.safeParse({ ...valid, phone: "  " }).error?.issues[0].message).toBe("required");
  });

  it("refuses long, malformed and out-of-order values", () => {
    expect(staffSchema.safeParse({ ...valid, staff_code: "x".repeat(21) }).error?.issues[0].message).toBe("tooLong");
    expect(staffSchema.safeParse({ ...valid, email: "nope" }).error?.issues[0].message).toBe("email");
    expect(staffSchema.safeParse({ ...valid, joined_on: "2024-13-01" }).error?.issues[0].message).toBe("invalidDate");
    expect(staffSchema.safeParse({ ...valid, left_on: "2024-06-02" }).error?.issues[0]).toMatchObject({
      path: ["left_on"],
      message: "leftBeforeJoined",
    });
    // The same day is fine.
    expect(staffSchema.parse({ ...valid, left_on: "2024-06-03" }).left_on).toBe("2024-06-03");
  });
});

describe("noteSchema", () => {
  it("trims the note and caps it at 200 characters", () => {
    expect(noteSchema.safeParse("x".repeat(201)).error?.issues[0].message).toBe("noteTooLong");
    expect(noteSchema.parse("  Flat tyre ")).toBe("Flat tyre");
  });
});
