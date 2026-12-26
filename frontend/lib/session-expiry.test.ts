import { describe, expect, it } from "vitest";

import { ApiError } from "./api";
import { isSessionExpired, loginRedirectFor } from "./session-expiry";

describe("lib/session-expiry", () => {
  it("sends a signed-out user to /login with the current path and query as next", () => {
    expect(loginRedirectFor("/admin/users", "")).toBe("/login?next=%2Fadmin%2Fusers");
    expect(loginRedirectFor("/admin/users", "?page=2&q=a b")).toBe(
      "/login?next=" + encodeURIComponent("/admin/users?page=2&q=a b"),
    );
  });

  it("never redirects from /login or /activate, so it can't loop", () => {
    expect(loginRedirectFor("/login", "?next=%2Fadmin")).toBeNull();
    expect(loginRedirectFor("/activate", "?token=x")).toBeNull();
    expect(loginRedirectFor("/activate/abc", "")).toBeNull();
  });

  it("does not treat look-alike paths as /login", () => {
    expect(loginRedirectFor("/login-help", "")).toBe("/login?next=%2Flogin-help");
  });

  it("counts only a 401 ApiError as an expired session", () => {
    expect(isSessionExpired(new ApiError(401, null))).toBe(true);
    expect(isSessionExpired(new ApiError(403, null))).toBe(false);
    expect(isSessionExpired(new Error("network"))).toBe(false);
  });
});
