import { describe, expect, it } from "vitest";

import type { AuditLog } from "@/types/api";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { AUDIT_ACTIONS, AUDIT_FIELDS, type AuditLabels, auditTargetName, formatChanges, isAuditAction } from "./audit-format";

// A stand-in for next-intl's t(): shows which label was asked for.
const labels: AuditLabels = {
  field: (field) => `<${field}>`,
  role: (role) => `<role ${role}>`,
  language: (language) => `<lang ${language}>`,
};

describe("formatChanges", () => {
  it("lists each field as old → new, separated by semicolons, with translated names and values", () => {
    expect(formatChanges({ full_name: ["Old", "New"], role: ["faculty", "finance"] }, labels)).toBe(
      "<full_name>: Old → New; <role>: <role faculty> → <role finance>",
    );
    expect(formatChanges({ preferred_language: ["en", "my"], email: ["a@b.co", "c@d.co"] }, labels)).toBe(
      "<preferred_language>: <lang en> → <lang my>; <email>: a@b.co → c@d.co",
    );
  });

  it("shows a dash for null or empty values", () => {
    expect(formatChanges({ email: [null, "a@b.co"] }, labels)).toBe("<email>: — → a@b.co");
    expect(formatChanges({ phone: ["", "  "] }, labels)).toBe("<phone>: — → —");
    expect(formatChanges({ role: [null, "student"] }, labels)).toBe("<role>: — → <role student>");
  });

  it("is empty when nothing changed", () => {
    expect(formatChanges({}, labels)).toBe("");
  });

  it("keeps unknown fields and values as they are", () => {
    expect(formatChanges({ nickname: ["a", "b"], role: ["faculty", "janitor"], preferred_language: ["en", "fr"] }, labels)).toBe(
      "nickname: a → b; <role>: <role faculty> → janitor; <preferred_language>: <lang en> → fr",
    );
  });

  it("prints numbers, booleans and objects readably", () => {
    expect(formatChanges({ count: [1, 2], flag: [true, false], extra: [{ a: 1 }, undefined] }, labels)).toBe(
      'count: 1 → 2; flag: true → false; extra: {"a":1} → —',
    );
  });
});

function log(overrides: Partial<AuditLog>): AuditLog {
  return {
    id: 1,
    action: "user.updated",
    target_type: "user",
    target_id: "7",
    target_name: null,
    changes: {},
    ip_address: null,
    created_at: "2026-12-26T10:00:00Z",
    actor: { id: 1, full_name: "Daw Admin" },
    ...overrides,
  };
}

describe("auditTargetName", () => {
  it("uses the target's current name from the API first", () => {
    expect(auditTargetName(log({ target_name: "Aye Aye Maung", changes: { full_name: [null, "Aye Aye"] } }))).toBe(
      "Aye Aye Maung",
    );
  });

  it("uses the actor's name when users acted on themselves (account set up)", () => {
    expect(auditTargetName(log({ action: "user.account_set_up", actor: { id: 7, full_name: "Aye Aye" } }))).toBe(
      "Aye Aye",
    );
  });

  it("uses the new full name from the changes", () => {
    expect(auditTargetName(log({ changes: { full_name: [null, "Aye Aye"] } }))).toBe("Aye Aye");
    expect(auditTargetName(log({ changes: { full_name: ["Aye", "Aye Aye"] } }))).toBe("Aye Aye");
  });

  it("is null when the name isn't in the entry, or the target isn't a user", () => {
    expect(auditTargetName(log({ action: "user.deactivated" }))).toBeNull();
    expect(auditTargetName(log({ changes: { full_name: ["Aye", " "] } }))).toBeNull();
    expect(auditTargetName(log({ target_type: "school", changes: { full_name: [null, "Demo"] } }))).toBeNull();
  });
});

describe("AUDIT_ACTIONS", () => {
  it("lists the actions the audit-log API filters by", () => {
    expect(AUDIT_ACTIONS).toEqual([
      "user.created",
      "user.updated",
      "user.role_changed",
      "user.activated",
      "user.deactivated",
      "user.password_reset",
      "user.account_set_up",
      "academic_year.created",
      "academic_year.updated",
      "academic_year.deleted",
      "academic_year.set_current",
      "term.created",
      "term.updated",
      "term.deleted",
      "grade.created",
      "grade.updated",
      "grade.deleted",
      "section.created",
      "section.updated",
      "section.deleted",
      "subject.created",
      "subject.updated",
      "subject.deleted",
      "curriculum.updated",
      "teaching_assignment.created",
      "teaching_assignment.updated",
      "teaching_assignment.deleted",
      "student.created",
      "student.updated",
      "student.deleted",
      "student.account_linked",
      "student.account_unlinked",
      "guardian.created",
      "guardian.updated",
      "guardian.deleted",
      "guardian.account_linked",
      "guardian.account_unlinked",
      "guardian_link.created",
      "guardian_link.updated",
      "guardian_link.deleted",
      "enrollment.created",
      "enrollment.updated",
      "enrollment.deleted",
      "attendance.submitted",
      "assignment.published",
      "submission.returned",
      "resource.published",
      "resource.archived",
      "question_paper.submitted",
      "marks.submitted",
      "marks.returned",
      "marks.approved",
      "marks.published",
      "student_remark.created",
      "teacher_request.created",
      "teacher_request.approved",
      "teacher_request.rejected",
      "school_settings.updated",
      "staff.created",
      "staff.updated",
      "staff.deleted",
      "staff.account_linked",
      "staff.account_unlinked",
      "staff_attendance.created",
      "staff_attendance.updated",
      "staff_attendance.deleted",
      "staff_attendance.month_closed",
    ]);
    expect(isAuditAction("user.created")).toBe(true);
    expect(isAuditAction("academic_year.set_current")).toBe(true);
    expect(isAuditAction("all")).toBe(false);
    expect(isAuditAction("toString")).toBe(false);
  });
});

/** The value at a dotted path ("user.created") of a messages object. */
function label(messages: object, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], messages);
}

describe("audit labels", () => {
  it("has an English and a Burmese label for every action", () => {
    for (const action of AUDIT_ACTIONS) {
      expect(typeof label(en.audit.actions, action), action).toBe("string");
      expect(typeof label(my.audit.actions, action), action).toBe("string");
    }
  });

  it("labels every field an entry's changes can hold, including the academic records' and guardians' fields", () => {
    expect(AUDIT_FIELDS).toEqual(
      expect.arrayContaining([
        "name",
        "name_my",
        "start_date",
        "end_date",
        "is_current",
        "academic_year",
        "order",
        "grade",
        "room",
        "class_teacher",
        "code",
        "subjects",
        "section",
        "subject",
        "teacher",
        "admission_no",
        "full_name",
        "date_of_birth",
        "gender",
        "admission_date",
        "is_active",
        "user",
        "student",
        "guardian",
        "relation",
        "pays_fees",
        "teachers_may_contact",
        "roll_no",
        "date",
        "status",
        "address_en",
        "address_my",
        "attendance_mode",
        "school_week",
      ]),
    );
    for (const field of AUDIT_FIELDS) {
      expect(typeof label(en.audit.fields, field), field).toBe("string");
      expect(typeof label(my.audit.fields, field), field).toBe("string");
    }
  });
});
