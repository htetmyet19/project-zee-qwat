import { describe, expect, it } from "vitest";

import { activeNavHref } from "./nav";

const NAV = [{ href: "/admin" }, { href: "/admin/users" }, { href: "/admin/timetable" }];

describe("activeNavHref", () => {
  it("matches the portal home exactly", () => {
    expect(activeNavHref(NAV, "/admin")).toBe("/admin");
  });

  it("prefers the most specific item over the portal home", () => {
    expect(activeNavHref(NAV, "/admin/users")).toBe("/admin/users");
  });

  it("keeps an item active on its sub-pages", () => {
    expect(activeNavHref(NAV, "/admin/users/42")).toBe("/admin/users");
  });

  it("matches whole path segments only", () => {
    expect(activeNavHref(NAV, "/admin/usersettings")).toBe("/admin");
  });

  it("returns null outside the nav", () => {
    expect(activeNavHref(NAV, "/finance")).toBeNull();
  });

  it("keeps an item active on its sub-pages outside its path", () => {
    const nav = [{ href: "/admin" }, { href: "/admin/users", subPages: [{ key: "auditLog", href: "/admin/audit-log" }] }];
    expect(activeNavHref(nav, "/admin/audit-log")).toBe("/admin/users");
    expect(activeNavHref(nav, "/admin/audit-log/x")).toBe("/admin/users");
    expect(activeNavHref(nav, "/admin/audit-logs")).toBe("/admin");
  });
});
