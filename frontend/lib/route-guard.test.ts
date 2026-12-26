import { describe, expect, it } from "vitest";

import { decideRedirect } from "./route-guard";

describe("lib/route-guard", () => {
  it("sends signed-out users to login, remembering the portal path", () => {
    expect(decideRedirect("/admin", null)).toBe("/login?next=%2Fadmin");
    expect(decideRedirect("/faculty/classes/2", null)).toBe("/login?next=%2Ffaculty%2Fclasses%2F2");
  });

  it("keeps users inside their own portal", () => {
    expect(decideRedirect("/admin/users", { role: "faculty" })).toBe("/faculty");
    expect(decideRedirect("/admin", { role: "school_admin" })).toBeNull();
    expect(decideRedirect("/admin", { role: "super_admin" })).toBe("http://localhost:8000/django-admin/");
  });

  it("lets the school admin open Finance, but not the other way round", () => {
    expect(decideRedirect("/finance/payroll", { role: "school_admin" })).toBeNull();
    expect(decideRedirect("/admin", { role: "finance" })).toBe("/finance");
    expect(decideRedirect("/finance", { role: "faculty" })).toBe("/faculty");
  });

  it("never redirects a signed-out user away from login (no loop)", () => {
    expect(decideRedirect("/login", null)).toBeNull();
    expect(decideRedirect("/login", { role: "school_admin" })).toBe("/admin");
  });

  it("leaves public pages alone", () => {
    expect(decideRedirect("/activate", { role: "student" })).toBeNull();
    expect(decideRedirect("/activate", null)).toBeNull();
    expect(decideRedirect("/administrator", null)).toBeNull();
  });

  it("sends the root path to login or the user's home", () => {
    expect(decideRedirect("/", null)).toBe("/login");
    expect(decideRedirect("/", { role: "parent" })).toBe("/parents");
  });
});
