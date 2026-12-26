import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchMeWithCookie } from "./server-me";

const ME = {
  id: 1,
  email: "admin@demo.test",
  full_name: "Admin",
  role: "school_admin",
  preferred_language: "en",
  school: { id: 1, name: "Demo School" },
};

describe("fetchMeWithCookie", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns null without calling the backend when there is no cookie", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchMeWithCookie(null)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards the cookie to Django and returns the user on 200", async () => {
    vi.stubEnv("BACKEND_URL", "http://backend.test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(ME), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await fetchMeWithCookie("sessionid=abc")).toEqual(ME);
    expect(fetchMock).toHaveBeenCalledWith("http://backend.test/api/auth/me/", {
      headers: { cookie: "sessionid=abc", accept: "application/json" },
      cache: "no-store",
    });
  });

  it("returns null when Django says signed out", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 403 })));
    expect(await fetchMeWithCookie("sessionid=expired")).toBeNull();
  });

  it("returns null and logs when the backend is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fetchMeWithCookie("sessionid=abc")).toBeNull();
    expect(errorSpy).toHaveBeenCalledOnce();
  });
});
