import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { PORTAL_NAV } from "./portal-nav";

describe("PORTAL_NAV", () => {
  it("covers the portals that still use it (Students has its own STUDENT_NAV)", () => {
    expect(Object.keys(PORTAL_NAV)).toEqual(["finance", "faculty", "parents"]);
  });

  it("gives each placeholder portal a home item at its own root", () => {
    const placeholders = Object.entries(PORTAL_NAV).filter(([portal]) => portal !== "finance");
    for (const [portal, nav] of placeholders) {
      expect(nav.map((i) => [i.key, i.href, i.built])).toEqual([["home", `/${portal}`, true]]);
    }
  });

  it("starts Finance at its dashboard and keeps every page under /finance", () => {
    expect(PORTAL_NAV.finance[0]).toMatchObject({ key: "dashboard", href: "/finance" });
    for (const item of PORTAL_NAV.finance.slice(1)) {
      expect(item).toMatchObject({ href: `/finance/${item.key === "feePrices" ? "fees" : item.key}`, built: true });
    }
  });

  it("has a nav.<key> label in both languages for every item", () => {
    for (const labels of [en.nav, my.nav] as Record<string, string>[]) {
      for (const item of Object.values(PORTAL_NAV).flat()) {
        expect(labels[item.key], item.key).toBeTruthy();
      }
    }
  });
});
