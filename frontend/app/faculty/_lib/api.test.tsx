import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fileUrl, send, uploadFile, useFacultyQuery, useSend } from "./api";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const request = vi.fn<typeof fetch>();
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=abc";
  request.mockImplementation(async () => Response.json({ id: "7", name: "a.pdf", size: 3 }));
  vi.stubGlobal("fetch", request);
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  document.cookie = "csrftoken=; Max-Age=0";
  vi.unstubAllGlobals();
  request.mockReset();
});

const paths = () => request.mock.calls.map(([url]) => url);

describe("the Faculty API", () => {
  it("reads once the path is known, and reads again after something is saved", async () => {
    let save: ReturnType<typeof useSend> | undefined;
    function Page({ path }: { path: string | null }) {
      const { data } = useFacultyQuery(path);
      save = useSend();
      return data ? "loaded" : "waiting";
    }
    const client = new QueryClient();
    const show = (path: string | null) =>
      act(async () => {
        root.render(
          <QueryClientProvider client={client}>
            <Page path={path} />
          </QueryClientProvider>,
        );
      });
    await show(null);
    expect(paths()).toEqual([]);
    await show("dashboard/");
    expect(paths()).toEqual(["/api/teacher/dashboard/"]);

    await act(async () => {
      await save!.mutateAsync({ method: "POST", path: "requests/", body: { kind: "leave" } });
    });
    expect(paths()).toEqual(["/api/teacher/dashboard/", "/api/teacher/requests/", "/api/teacher/dashboard/"]);
    expect(request.mock.calls[1][1]).toMatchObject({ method: "POST", body: '{"kind":"leave"}' });
  });

  it("sends a file as it is, and links to it by ID", async () => {
    const file = new File(["%PDF"], "a.pdf");
    expect(await uploadFile(file)).toEqual({ id: "7", name: "a.pdf", size: 3 });
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("/api/teacher/files/");
    expect((init?.body as FormData).get("file")).toBeInstanceOf(File);
    expect(new Headers(init?.headers).has("Content-Type")).toBe(false); // the browser adds the boundary
    expect(fileUrl("7")).toBe("/api/teacher/files/7/");
  });

  it("gets the CSRF cookie first when the browser has none, for a save and for a file", async () => {
    const saves: [string, () => Promise<unknown>][] = [
      ["/api/teacher/requests/", () => send({ method: "POST", path: "requests/", body: {} })],
      ["/api/teacher/files/", () => uploadFile(new File(["%PDF"], "a.pdf"))],
    ];
    for (const [path, save] of saves) {
      request.mockClear();
      document.cookie = "csrftoken=; Max-Age=0";
      request.mockImplementationOnce(async () => {
        document.cookie = "csrftoken=new";
        return Response.json({});
      });
      await save();
      expect(paths()).toEqual(["/api/auth/csrf/", path]);
      expect(new Headers(request.mock.calls[1][1]?.headers).get("X-CSRFToken")).toBe("new");
    }
  });
});
