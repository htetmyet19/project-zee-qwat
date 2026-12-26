import { describe, expect, it } from "vitest";

import { ApiError } from "./api";
import { shouldRetry } from "./query-retry";

describe("lib/query-retry", () => {
  it("never retries client errors", () => {
    for (const status of [400, 401, 403, 404, 429]) {
      expect(shouldRetry(0, new ApiError(status, null))).toBe(false);
    }
  });

  it("retries server and network errors up to three times", () => {
    expect(shouldRetry(0, new ApiError(500, null))).toBe(true);
    expect(shouldRetry(2, new ApiError(503, null))).toBe(true);
    expect(shouldRetry(3, new ApiError(503, null))).toBe(false);
    expect(shouldRetry(0, new TypeError("Failed to fetch"))).toBe(true);
    expect(shouldRetry(3, new TypeError("Failed to fetch"))).toBe(false);
  });
});
