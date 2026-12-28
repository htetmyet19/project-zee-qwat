import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import type { Guardian, GuardianLink } from "@/types/guardians";

import {
  currentPayer,
  guardianSchema,
  linkErrorToFieldErrors,
  linkFlagsSchema,
  matchingPhone,
  readGuardianFilters,
  RELATIONS,
} from "./guardian-form";

function guardian(id: number, phone: string): Guardian {
  return { id, full_name: `Guardian ${id}`, name_my: "", phone, email: "", user: null, students: [] };
}

function link(id: number, pays_fees: boolean): GuardianLink {
  return {
    id,
    student: 31,
    guardian: 100 + id,
    relation: "mother",
    pays_fees,
    teachers_may_contact: false,
    guardian_detail: { id: 100 + id, full_name: "Daw Mya", name_my: "", phone: "09123456789", email: "", user: null },
    student_name: "Kyaw Kyaw",
    student_name_my: "",
    student_admission_no: "DS-0001",
    other_students: [],
  };
}

/** Each issue as [field, message key]. */
const issues = (value: object) => guardianSchema.safeParse(value).error?.issues.map((i) => [i.path[0], i.message]);

describe("guardianSchema", () => {
  it("trims, lowercases the email and saves the phone in its 09 form", () => {
    expect(
      guardianSchema.parse({ full_name: " Daw Mya Mya ", name_my: "", phone: "+95 9 123-456-789", email: " Mya@Example.COM " }),
    ).toEqual({ full_name: "Daw Mya Mya", name_my: "", phone: "09123456789", email: "mya@example.com" });
  });

  it("names each wrong field with a key under admin.guardians.errors", () => {
    expect(issues({ full_name: "", name_my: "", phone: "01 234 567", email: "nope" })).toEqual([
      ["full_name", "required"],
      ["phone", "phoneInvalid"],
      ["email", "emailInvalid"],
    ]);
    expect(issues({ full_name: "A".repeat(151), name_my: "မ".repeat(151), phone: "09123456789", email: "" })).toEqual([
      ["full_name", "tooLong"],
      ["name_my", "tooLong"],
    ]);
  });

  it("gives an empty phone only the required message", () => {
    expect(issues({ full_name: "A", name_my: "", phone: "", email: "" })).toEqual([["phone", "required"]]);
  });
});

describe("linkFlagsSchema", () => {
  it("asks for one of the four relations", () => {
    expect(RELATIONS).toEqual(["mother", "father", "grandparent", "guardian"]);
    expect(linkFlagsSchema.safeParse({ relation: "", pays_fees: true, teachers_may_contact: false }).error?.issues[0].message).toBe(
      "relationRequired",
    );
    expect(linkFlagsSchema.parse({ relation: "grandparent", pays_fees: false, teachers_may_contact: true })).toEqual({
      relation: "grandparent",
      pays_fees: false,
      teachers_may_contact: true,
    });
  });
});

describe("linkErrorToFieldErrors", () => {
  it("lifts the new guardian's field errors to top-level fields", () => {
    const nested = new ApiError(400, {
      new_guardian: { phone: ["Enter a Myanmar mobile number, such as 09 123 456 789."] },
      relation: ["x"],
    });
    expect(linkErrorToFieldErrors(nested)).toEqual({
      fields: { phone: "Enter a Myanmar mobile number, such as 09 123 456 789.", relation: "x" },
    });
  });

  it("keeps a detail as the form message", () => {
    const race = new ApiError(400, { detail: "Another guardian was just made the fee payer. Reload and try again." });
    expect(linkErrorToFieldErrors(race).form).toBe("Another guardian was just made the fee payer. Reload and try again.");
  });

  it("gives nothing for a body that isn't a DRF error", () => {
    expect(linkErrorToFieldErrors(new ApiError(500, "<html>"))).toEqual({ fields: {} });
  });
});

describe("currentPayer", () => {
  it("finds the link that pays the fees, other than the one being edited", () => {
    expect(currentPayer([link(1, false), link(2, true)])?.id).toBe(2);
    expect(currentPayer([link(2, true)], 2)).toBeUndefined();
    expect(currentPayer([link(1, false)])).toBeUndefined();
  });
});

describe("matchingPhone", () => {
  it("keeps the guardians with exactly this phone", () => {
    expect(
      matchingPhone([guardian(1, "09123456789"), guardian(2, "091234567890")], "09123456789").map((g) => g.id),
    ).toEqual([1]);
  });
});

describe("readGuardianFilters", () => {
  it("reads the search and the page from the URL", () => {
    expect(readGuardianFilters(new URLSearchParams("search=mya&page=3"))).toEqual({ search: "mya", page: 3 });
    expect(readGuardianFilters(new URLSearchParams("page=x"))).toEqual({ search: "", page: 1 });
  });
});
