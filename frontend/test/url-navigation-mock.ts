// A next/navigation mock whose useSearchParams follows window.history.replaceState,
// so components using useUrlFilters re-render after a filter change, as in the browser.
import { useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const original = window.history.replaceState.bind(window.history);
window.history.replaceState = (...args: Parameters<History["replaceState"]>) => {
  original(...args);
  listeners.forEach((notify) => notify());
};

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** Use as: vi.mock("next/navigation", async () => (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/finance")); */
export function createNavigationMock(pathname: string) {
  return {
    useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
    usePathname: () => pathname,
    useSearchParams: () => {
      const search = useSyncExternalStore(subscribe, () => window.location.search);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
}

/** Sets the URL before (or between) renders, e.g. setTestUrl("/admin/finance", "?tab=reports"). Call inside act() once rendered. */
export function setTestUrl(pathname: string, search = ""): void {
  window.history.replaceState(null, "", `${pathname}${search}`);
}
