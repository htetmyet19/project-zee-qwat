import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";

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
