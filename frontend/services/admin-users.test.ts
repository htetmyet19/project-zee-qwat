import { describe, expect, it } from "vitest";

import { schoolUsersQueryString } from "./admin-users";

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
