import { describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, getCookie } from "./api";

describe("lib/api", () => {
  it("reads a cookie by name", () => {
    expect(getCookie("csrftoken", "a=1; csrftoken=abc; b=2")).toBe("abc");
    expect(getCookie("csrftoken", "a=1")).toBeNull();
  });

  it("sends the CSRF header on POST but not GET", async () => {
    document.cookie = "csrftoken=tok";
    // A fresh Response per call: a body can only be read once.
    const fetchMock = vi.fn().mockImplementation(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch("/api/x/", { method: "POST", body: "{}" });
    await apiFetch("/api/x/");
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get("X-CSRFToken")).toBe("tok");
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get("X-CSRFToken")).toBeNull();
  });

  it("throws ApiError with status and body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"detail":"no"}', { status: 400 })));
    await expect(apiFetch("/api/x/")).rejects.toMatchObject({ status: 400, data: { detail: "no" } });
  });

  it("returns undefined for 204", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(apiFetch("/api/x/")).resolves.toBeUndefined();
  });

  it("throws ApiError with the raw text when the error body is not JSON", async () => {
    const html = "<!DOCTYPE html><html><body><h1>Forbidden (403)</h1></body></html>";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(html, { status: 403, headers: { "Content-Type": "text/html; charset=utf-8" } }),
      ),
    );
    const error = await apiFetch("/api/auth/login/", { method: "POST", body: "{}" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, data: html });
  });
});
