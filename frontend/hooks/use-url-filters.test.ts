import { describe, expect, it } from "vitest";

import { filtersQueryString, readPage } from "./use-url-filters";

describe("readPage", () => {
  it("accepts whole numbers above 1 and falls back to 1", () => {
    expect(readPage(new URLSearchParams("page=3"))).toBe(3);
    for (const bad of ["", "page=1", "page=0", "page=-2", "page=abc"]) {
      expect(readPage(new URLSearchParams(bad)), bad).toBe(1);
    }
  });
});

describe("filtersQueryString", () => {
  it("keeps trimmed non-empty values and pages after the first", () => {
    expect(filtersQueryString({ search: " aye ", role: "", page: 2 })).toBe("?search=aye&page=2");
    expect(filtersQueryString({ action: "", page: 1 })).toBe("");
  });
});
