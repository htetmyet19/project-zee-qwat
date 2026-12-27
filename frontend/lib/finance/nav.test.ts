import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { FINANCE_NAV } from "./nav";

describe("FINANCE_NAV", () => {
  it("has a label in both languages for every item", () => {
    for (const labels of [en.nav, my.nav] as Record<string, string>[]) {
      for (const item of FINANCE_NAV) expect(labels[item.key], item.key).toBeTruthy();
    }
  });

  it("marks exactly the pages that exist as built", () => {
    for (const item of FINANCE_NAV) {
      const folder = item.href.replace("/finance", "app/finance/(portal)");
      expect(existsSync(`${folder}/page.tsx`), item.href).toBe(item.built);
    }
  });
});
