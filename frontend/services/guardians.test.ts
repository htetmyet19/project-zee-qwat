// The guardian hooks with a real QueryClient and a mocked fetch: which URL
// each query reads, what a mutation sends, and which queries it refreshes.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useCreateGuardianLink, useGuardianLinks, useGuardians } from "./guardians";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const emptyPage = { count: 0, next: null, previous: null, results: [] };

function stubApi() {
  const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
    init?.method === "POST" ? json(201, { id: 5, ...JSON.parse(String(init.body)) }) : json(200, emptyPage),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The GET calls whose path is `path`, as parsed URLs. */
function gets(fetchMock: ReturnType<typeof stubApi>, path: string): URL[] {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET") === "GET")
    .map(([url]) => new URL(url, "http://x"))
    .filter((url) => url.pathname === path);
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let queryClient: QueryClient;

beforeEach(() => {
  document.cookie = "csrftoken=t";
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  queryClient.clear();
});

/** Renders `hook` inside a QueryClientProvider; `current()` is its latest result. */
function renderHook<T>(hook: () => T): { current: () => T } {
  let result: T;
  function Probe() {
    result = hook();
    return null;
  }
  act(() => root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe))));
  return { current: () => result };
}

async function flush() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

describe("guardian services", () => {
  it("reads guardians and links with their filters", async () => {
    const fetchMock = stubApi();
    renderHook(() => {
      useGuardians({ search: "09 123", page: 2 });
      useGuardianLinks({ student: 31 });
    });
    await flush();

    const [list] = gets(fetchMock, "/api/admin/guardians/");
    expect(list.searchParams.get("search")).toBe("09 123");
    expect(list.searchParams.get("page")).toBe("2");
    const [links] = gets(fetchMock, "/api/admin/guardian-links/");
    expect(links.search).toBe("?student=31");
  });

  it("creating a link posts the body and refreshes every guardian query", async () => {
    const fetchMock = stubApi();
    const hook = renderHook(() => {
      useGuardians({});
      return useCreateGuardianLink();
    });
    await flush();
    expect(gets(fetchMock, "/api/admin/guardians/")).toHaveLength(1);

    const body = {
      student: 31,
      new_guardian: { full_name: "U Ba", name_my: "", phone: "09123456789", email: "" },
      relation: "father" as const,
      pays_fees: true,
      teachers_may_contact: false,
    };
    await act(async () => {
      await hook.current().mutateAsync(body);
    });
    await flush();

    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0][0]).toBe("/api/admin/guardian-links/");
    expect(JSON.parse(String(posts[0][1]!.body))).toEqual(body);
    expect(gets(fetchMock, "/api/admin/guardians/")).toHaveLength(2);
  });
});
