import { describe, expect, it } from "vitest";

import messages from "@/messages/en.json";

import { ADMIN_NAV } from "./admin-nav";
import { breadcrumbFor } from "./breadcrumb";

const labels: Record<string, string> = messages.nav;
const labelFor = (key: string) => labels[key];

describe("breadcrumbFor", () => {
  it("names the section for a sub-page", () => {
    expect(breadcrumbFor("/admin/users/5", ADMIN_NAV, "Admin", labelFor)).toEqual(["Admin", "Users"]);
  });

  it("names the portal home", () => {
    expect(breadcrumbFor("/admin", ADMIN_NAV, "Admin", labelFor)).toEqual(["Admin", "Dashboard"]);
  });

  it("names a sub-page under its section", () => {
    expect(breadcrumbFor("/admin/audit-log", ADMIN_NAV, "Admin", labelFor)).toEqual(["Admin", "Users", "Audit log"]);
  });

  it("names an unbuilt section", () => {
    expect(breadcrumbFor("/admin/timetable", ADMIN_NAV, "Admin", labelFor)).toEqual(["Admin", "Timetable"]);
  });

  it("shows only the portal for a path outside its nav", () => {
    expect(breadcrumbFor("/admin/nope", ADMIN_NAV, "Admin", labelFor)).toEqual(["Admin"]);
    expect(breadcrumbFor("/finance", ADMIN_NAV, "Admin", labelFor)).toEqual(["Admin"]);
  });
});

describe("breadcrumbFor with a one-item portal nav", () => {
  const nav = [{ key: "home", href: "/faculty" }];
  const label = () => "Home";

  it("names the home page and keeps it on sub-pages", () => {
    expect(breadcrumbFor("/faculty", nav, "Faculty", label)).toEqual(["Faculty", "Home"]);
    expect(breadcrumbFor("/faculty/classes", nav, "Faculty", label)).toEqual(["Faculty", "Home"]);
  });
});
