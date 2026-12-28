import { describe, expect, it } from "vitest";

import messages from "@/messages/en.json";

import { ADMIN_NAV } from "./admin-nav";
import { breadcrumbFor } from "./breadcrumb";
import { activeNavHref } from "./nav";

describe("ADMIN_NAV", () => {
  it("lists the admin sections in sidebar order", () => {
    expect(ADMIN_NAV.map((i) => i.key)).toEqual([
      "dashboard",
      "users",
      "admissions",
      "students",
      "faculty",
      "academics",
      "attendance",
      "timetable",
      "exams",
      "finance",
      "communication",
      "reports",
      "settings",
      "events",
    ]);
  });

  it("marks the dashboard, users, students, faculty, academics, finance and settings as built", () => {
    expect(ADMIN_NAV.filter((i) => i.built).map((i) => i.key)).toEqual([
      "dashboard",
      "users",
      "students",
      "faculty",
      "academics",
      "finance",
      "settings",
    ]);
  });

  it("gives every item its own href", () => {
    expect(new Set(ADMIN_NAV.map((i) => i.href)).size).toBe(14);
  });

  it("links the dashboard to /admin and every other item to /admin/<key>", () => {
    for (const item of ADMIN_NAV) {
      expect(item.href).toBe(item.key === "dashboard" ? "/admin" : `/admin/${item.key}`);
    }
  });

  it("has a nav.<key> label in en.json for every item and sub-page", () => {
    const labels: Record<string, string> = messages.nav;
    for (const item of ADMIN_NAV) {
      expect(labels[item.key], item.key).toBeTruthy();
      for (const sub of item.subPages ?? []) {
        expect(labels[sub.key], sub.key).toBeTruthy();
      }
    }
  });

  it("files the audit log under Users", () => {
    expect(ADMIN_NAV.find((i) => i.key === "users")!.subPages).toEqual([{ key: "auditLog", href: "/admin/audit-log" }]);
  });

  it("files the guardian list under Students", () => {
    expect(ADMIN_NAV.find((i) => i.key === "students")!.subPages).toEqual([
      { key: "guardians", href: "/admin/students/guardians" },
    ]);
    const labels: Record<string, string> = messages.nav;
    expect(breadcrumbFor("/admin/students/guardians", ADMIN_NAV, "Admin", (k) => labels[k])).toEqual([
      "Admin",
      "Students",
      "Guardians",
    ]);
    expect(activeNavHref(ADMIN_NAV, "/admin/students/guardians")).toBe("/admin/students");
  });
});
