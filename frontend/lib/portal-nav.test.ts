import { describe, expect, it } from "vitest";

import messages from "@/messages/en.json";

import { PORTAL_NAV } from "./portal-nav";

describe("PORTAL_NAV", () => {
  it("covers the portals that still use it (Students has its own STUDENT_NAV)", () => {
    expect(Object.keys(PORTAL_NAV)).toEqual(["finance", "faculty", "parents"]);
  });

  it("gives each placeholder portal a home item at its own root", () => {
    for (const [portal, nav] of Object.entries(PORTAL_NAV)) {
      expect(nav.map((i) => [i.key, i.href, i.built])).toEqual([["home", `/${portal}`, true]]);
    }
  });

  it("has a nav.<key> label in en.json for every item", () => {
    const labels: Record<string, string> = messages.nav;
    for (const item of Object.values(PORTAL_NAV).flat()) {
      expect(labels[item.key], item.key).toBeTruthy();
    }
  });
});
