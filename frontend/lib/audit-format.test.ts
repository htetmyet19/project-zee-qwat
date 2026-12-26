import { describe, expect, it } from "vitest";

import type { AuditLog } from "@/types/api";

import { AUDIT_ACTIONS, auditTargetName, formatChanges, isAuditAction } from "./audit-format";

describe("formatChanges", () => {
  it("lists each field as old → new, separated by semicolons", () => {
    expect(formatChanges({ full_name: ["Old", "New"], role: ["faculty", "finance"] })).toBe(
      "full_name: Old → New; role: faculty → finance",
    );
  });

  it("shows a dash for null or empty values", () => {
    expect(formatChanges({ email: [null, "a@b.co"] })).toBe("email: — → a@b.co");
    expect(formatChanges({ phone: ["", "  "] })).toBe("phone: — → —");
  });

  it("is empty when nothing changed", () => {
    expect(formatChanges({})).toBe("");
  });

  it("prints numbers, booleans and objects readably", () => {
    expect(formatChanges({ count: [1, 2], flag: [true, false], extra: [{ a: 1 }, undefined] })).toBe(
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
    ]);
    expect(isAuditAction("user.created")).toBe(true);
    expect(isAuditAction("all")).toBe(false);
    expect(isAuditAction("toString")).toBe(false);
  });
});
