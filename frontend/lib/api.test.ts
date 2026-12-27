import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, DRF_PAGE_SIZE, ensureCsrf, getCookie } from "./api";

describe("DRF_PAGE_SIZE", () => {
  it("matches PAGE_SIZE in the backend settings", () => {
    const settings = readFileSync(join(process.cwd(), "..", "backend", "config", "settings.py"), "utf8");
    const match = settings.match(/"PAGE_SIZE":\s*(\d+)/);
    expect(match, "PAGE_SIZE in backend/config/settings.py").not.toBeNull();
    expect(DRF_PAGE_SIZE).toBe(Number(match![1]));
  });
});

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
  it("sets a JSON Content-Type for a string body", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch("/api/x/", { method: "POST", body: JSON.stringify({ a: 1 }) });
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get("Content-Type")).toBe("application/json");
  });

  it("leaves Content-Type unset for FormData, Blob, URLSearchParams and ArrayBuffer bodies", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const form = new FormData();
    form.append("file", new Blob(["x"], { type: "text/plain" }), "x.txt");
    const bodies: BodyInit[] = [form, new Blob(["x"]), new URLSearchParams({ a: "1" }), new ArrayBuffer(1)];
    for (const body of bodies) {
      await apiFetch("/api/upload/", { method: "POST", body });
    }
    // The browser sets the right type itself, e.g. multipart/form-data with its boundary.
    for (const call of fetchMock.mock.calls) {
      expect(new Headers(call[1].headers).get("Content-Type")).toBeNull();
    }
  });

  it("ensureCsrf calls GET /api/auth/csrf/", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await ensureCsrf();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/csrf/");
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });
});
