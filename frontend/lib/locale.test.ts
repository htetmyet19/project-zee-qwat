import { afterEach, describe, expect, it } from "vitest";

import { getCookie } from "./api";
import { setLocaleCookie } from "./locale";

function clearLocaleCookie() {
  document.cookie = "NEXT_LOCALE=; Path=/; Max-Age=0";
}

describe("setLocaleCookie", () => {
  afterEach(clearLocaleCookie);

  it("writes the NEXT_LOCALE cookie", () => {
    setLocaleCookie("my");
    expect(document.cookie).toContain("NEXT_LOCALE=my");
  });

  it("replaces the previous choice", () => {
    setLocaleCookie("my");
    setLocaleCookie("en");
    expect(getCookie("NEXT_LOCALE")).toBe("en");
  });
});
