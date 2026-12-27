import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { readError } from "./errors";

describe("readError", () => {
  it("passes the API's stable code through", () => {
    const data = { code: "marks_invalid", params: { max: 50 }, fields: { a: "required" } };
    expect(readError(new ApiError(400, data))).toEqual(data);
  });

  it("names failures that carry no code", () => {
    expect(readError(new ApiError(401, { detail: "Authentication credentials were not provided." })).code).toBe(
      "signed_out",
    );
    expect(readError(new ApiError(403, { detail: "Not allowed." })).code).toBe("not_allowed");
    expect(readError(new ApiError(500, "<html>")).code).toBe("server");
    expect(readError(new ApiError(413, "too big")).code).toBe("generic");
    expect(readError(new TypeError("Failed to fetch")).code).toBe("network");
  });
});

describe("faculty.errors", () => {
  it("explains every error code of the Faculty API in both languages", () => {
    const codes = new Set<string>();
    for (const app of ["teacher_portal", "attendance", "assignments", "examinations"]) {
      const folder = path.join(process.cwd(), "../backend/apps", app);
      for (const file of readdirSync(folder).filter((name) => name.endsWith(".py"))) {
        const source = readFileSync(path.join(folder, file), "utf8");
        for (const [, code] of source.matchAll(/(?:ApiError\(\s*|errors\[[^\]]+\] = |fields=\{[^}]*?: )"(\w+)"/g)) {
          codes.add(code);
        }
      }
    }
    expect(codes.size).toBeGreaterThan(30);
    for (const code of codes) {
      expect(en.faculty.errors, code).toHaveProperty(code);
      expect(my.faculty.errors, code).toHaveProperty(code);
    }
  });
});
