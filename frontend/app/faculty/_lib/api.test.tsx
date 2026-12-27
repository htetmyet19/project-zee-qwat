import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";

import type { FacultySettings } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.resetModules();
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  act(() => root.unmount());
});

describe("useFacultyQuery", () => {
  it("shows \"not connected\" at once in a production build, without trying again", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { useFacultyQuery } = await import("./api");
    vi.unstubAllEnvs(); // api.ts has read it; React still needs its test build
    const seen: { isError: boolean; failureCount: number }[] = [];
    function Page() {
      const { isError, failureCount } = useFacultyQuery("classes/");
      seen.push({ isError, failureCount });
      return null;
    }
    // Retries by default, like the shared client does for a 503.
    const client = new QueryClient({ defaultOptions: { queries: { retry: 3 } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Page />
        </QueryClientProvider>,
      );
    });
    await vi.waitFor(() => expect(seen.at(-1)).toEqual({ isError: true, failureCount: 1 }), { timeout: 900 });
  });
});

describe("SampleLabel", () => {
  it("starts the sample again when the teacher leaves the portal, as at logout", async () => {
    const { SampleLabel } = await import("../_components/SampleLabel");
    const { sampleGet, sampleSend } = await import("./sample-api");
    const notices = async () => (await sampleGet<FacultySettings>("settings/")).notifications.notices;
    act(() => {
      root.render(
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
          <SampleLabel />
        </NextIntlClientProvider>,
      );
    });
    const before = await notices();
    await sampleSend({ method: "PATCH", path: "settings/", body: { notifications: { notices: !before } } });
    expect(await notices()).toBe(!before);
    act(() => root.render(null));
    await vi.waitFor(async () => expect(await notices()).toBe(before));
  });
});
