import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useLogout } from "./use-logout";

const replace = vi.fn();
const logoutRequest = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/services/auth", () => ({ logout: () => logoutRequest() }));

// Lets React flush updates inside act() without warnings.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderUseLogout(queryClient: QueryClient) {
  const result: { current: ReturnType<typeof useLogout> | null } = { current: null };
  function Probe() {
    result.current = useLogout();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  return result as { current: ReturnType<typeof useLogout> };
}

describe("useLogout", () => {
  beforeEach(() => {
    replace.mockReset();
    logoutRequest.mockReset();
  });

  it("clears every cached query and goes to /login on success", async () => {
    logoutRequest.mockResolvedValue(undefined);
    const queryClient = new QueryClient();
    queryClient.setQueryData(["me"], { id: 1 });
    const hook = renderUseLogout(queryClient);

    await act(() => hook.current.logout());

    expect(queryClient.getQueryData(["me"])).toBeUndefined();
    expect(replace).toHaveBeenCalledWith("/login");
    expect(hook.current.failed).toBe(false);
  });

  it("stays on the page, keeps the cache and reports failure when logout fails", async () => {
    logoutRequest.mockRejectedValue(new Error("network"));
    const queryClient = new QueryClient();
    queryClient.setQueryData(["me"], { id: 1 });
    const hook = renderUseLogout(queryClient);

    await act(() => hook.current.logout());

    expect(queryClient.getQueryData(["me"])).toEqual({ id: 1 });
    expect(replace).not.toHaveBeenCalled();
    expect(hook.current.failed).toBe(true);
    expect(hook.current.loggingOut).toBe(false);
  });
});
