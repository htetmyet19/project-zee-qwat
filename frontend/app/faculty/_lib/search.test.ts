import { describe, expect, it } from "vitest";

import { FACULTY_TASKS, type SearchItem, searchItems } from "./search";

const item = (label: string, ...words: string[]): SearchItem => ({
  id: label,
  label,
  href: `/${label}`,
  words: [label, ...words],
});

const students = [
  item("Aye Chan", "အေးချမ်း", "DEMO-0001", "Grade 5 (A)", "ပဉ္စမတန်း (A)"),
  item("Hnin Ei", "နှင်းအိ", "DEMO-0002", "Grade 5 (A)", "ပဉ္စမတန်း (A)"),
  item("Min Aye", "မင်းအေး", "DEMO-0012", "Grade 6 (A)", "ဆဋ္ဌမတန်း (A)"),
];
const found = (query: string) => searchItems(students, query).map((row) => row.label);

describe("searchItems", () => {
  it("finds names in English or Burmese, whatever language is on screen", () => {
    expect(found("hnin")).toEqual(["Hnin Ei"]);
    expect(found("နှင်း")).toEqual(["Hnin Ei"]);
  });

  it("puts names that start with the text first", () => {
    expect(found("aye")).toEqual(["Aye Chan", "Min Aye"]);
  });

  it("needs every word, in any order", () => {
    expect(found("chan aye")).toEqual(["Aye Chan"]);
    expect(found("aye zaw")).toEqual([]);
  });

  it("accepts Burmese digits, missing spaces and missing brackets", () => {
    expect(found("၀၀၁၂")).toEqual(["Min Aye"]);
    expect(found("5a")).toEqual(["Aye Chan", "Hnin Ei"]);
    expect(found("grade 6 a")).toEqual(["Min Aye"]);
    expect(found("demo 0002")).toEqual(["Hnin Ei"]);
  });

  it("does not mix a class with digits inside a student ID", () => {
    const other = item("Zaw Lin", "DEMO-0015", "Grade 6 (B)");
    expect(searchItems([other], "grade 5 b")).toEqual([]);
    expect(searchItems([other], "6b")).toEqual([other]);
    expect(searchItems([other], "demo0015")).toEqual([other]);
  });

  it("finds nothing for blank text or punctuation", () => {
    expect(found("  ")).toEqual([]);
    expect(found("()")).toEqual([]);
  });
});

describe("FACULTY_TASKS", () => {
  const task = (query: string) =>
    searchItems(
      FACULTY_TASKS.map((row) => ({ id: row.key, label: row.key, href: row.href, words: [row.words] })),
      query,
    ).map((row) => row.id);

  it("understands everyday words in both languages", () => {
    expect(task("absent")).toContain("attendance");
    expect(task("ပျက်")).toContain("attendance");
    expect(task("holiday")).toContain("leave");
    expect(task("ခွင့်")).toContain("leave");
    expect(task("parent")).toContain("message");
    expect(task("အိမ်စာ")).toContain("homework");
    expect(task("စကားဝှက်")).toContain("password");
  });
});
