import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { FACULTY_NAV } from "./faculty-nav";

describe("FACULTY_NAV", () => {
  it("has Home and the 13 Faculty components, each with a real page", () => {
    expect(FACULTY_NAV).toHaveLength(14);
    for (const item of FACULTY_NAV) {
      expect(existsSync(path.join(process.cwd(), "app", item.href, "page.tsx")), item.href).toBe(true);
    }
  });

  it("is labelled in both languages", () => {
    for (const { key } of FACULTY_NAV) {
      expect((en.nav as Record<string, string>)[key], key).toBeTruthy();
      expect((my.nav as Record<string, string>)[key], key).toBeTruthy();
    }
  });
});
