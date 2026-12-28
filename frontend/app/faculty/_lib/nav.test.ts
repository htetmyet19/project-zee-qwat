import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { FACULTY_NAV } from "./nav";

describe("FACULTY_NAV", () => {
  it("has Home and the 13 Faculty components: a real page for each one that is built", () => {
    expect(FACULTY_NAV).toHaveLength(14);
    for (const item of FACULTY_NAV) {
      expect(existsSync(path.join(process.cwd(), "app", item.href, "page.tsx")), item.href).toBe(item.built);
    }
  });

  it("says coming soon only where no module provides the data yet", () => {
    expect(FACULTY_NAV.filter((item) => !item.built).map((item) => item.key)).toEqual([
      "timetable",
      "announcements",
      "messages",
    ]);
  });

  it("is labelled in both languages", () => {
    for (const { key } of FACULTY_NAV) {
      expect((en.nav as Record<string, string>)[key], key).toBeTruthy();
      expect((my.nav as Record<string, string>)[key], key).toBeTruthy();
    }
  });
});
