import { describe, expect, it } from "vitest";

import { PORTAL_PATHS, portalForPath, roleHome, safeNext } from "./roles";

describe("lib/roles", () => {
  it("maps every non-super-admin role to its portal path", () => {
    expect(PORTAL_PATHS).toEqual({
      school_admin: "/admin",
      finance: "/finance",
      faculty: "/faculty",
      student: "/students",
      parent: "/parents",
    });
  });

  it("returns each role's home", () => {
    expect(roleHome("school_admin")).toBe("/admin");
    expect(roleHome("student")).toBe("/students");
    expect(roleHome("super_admin")).toBe("http://localhost:8000/django-admin/");
  });

  it("finds the portal that owns a path, matching whole segments only", () => {
    expect(portalForPath("/admin/users/3")).toBe("school_admin");
    expect(portalForPath("/admin")).toBe("school_admin");
    expect(portalForPath("/parents")).toBe("parent");
    expect(portalForPath("/administrator")).toBeNull();
    expect(portalForPath("/login")).toBeNull();
    expect(portalForPath("/")).toBeNull();
  });

  it("only follows `next` when it is a same-origin path inside a portal the role may open", () => {
    expect(safeNext("/admin/users", "school_admin")).toBe("/admin/users");
    expect(safeNext("/admin/users?page=2", "school_admin")).toBe("/admin/users?page=2");
    expect(safeNext("/finance", "school_admin")).toBe("/finance"); // may open Finance, see canOpenPortal
    expect(safeNext("/faculty", "school_admin")).toBe("/admin");
    expect(safeNext("//evil.example", "school_admin")).toBe("/admin");
    expect(safeNext("/\\evil.example", "school_admin")).toBe("/admin");
    expect(safeNext("https://evil.example/admin", "school_admin")).toBe("/admin");
    expect(safeNext("admin/users", "school_admin")).toBe("/admin");
    expect(safeNext(null, "faculty")).toBe("/faculty");
    expect(safeNext("/admin", "super_admin")).toBe("http://localhost:8000/django-admin/");
  });
});
