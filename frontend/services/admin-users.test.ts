import { describe, expect, it } from "vitest";

import { auditLogsQueryString, schoolUsersQueryString } from "./admin-users";

describe("schoolUsersQueryString", () => {
  it("is empty for no filters on the first page", () => {
    expect(schoolUsersQueryString({})).toBe("");
    expect(schoolUsersQueryString({ search: "  ", role: "", status: "", page: 1 })).toBe("");
  });

  it("sends trimmed, encoded filters and pages after the first", () => {
    expect(schoolUsersQueryString({ search: " Aye Aye ", role: "student", status: "pending", page: 3 })).toBe(
      "?search=Aye+Aye&role=student&status=pending&page=3",
    );
    expect(schoolUsersQueryString({ search: "a&b=c" })).toBe("?search=a%26b%3Dc");
  });
});

describe("auditLogsQueryString", () => {
  it("is empty for no filters on the first page", () => {
    expect(auditLogsQueryString({})).toBe("");
    expect(auditLogsQueryString({ action: "", page: 1 })).toBe("");
  });

  it("sends the action, the user and pages after the first", () => {
    expect(auditLogsQueryString({ action: "user.created", user: 7, page: 2 })).toBe("?action=user.created&user=7&page=2");
  });
});
