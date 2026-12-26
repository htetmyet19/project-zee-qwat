// List filters and the page number kept in the URL query (?search=..&page=2),
// so going back to a list, reloading or sharing the link keeps its place.
// Pages using this need a <Suspense> boundary (useSearchParams).

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";

/** Flat filter values; `page` is 1-based. Empty strings and page 1 stay out of the URL. */
export type UrlFilters = { page: number } & Record<string, string | number>;

/** A page number from the URL: a whole number above 1, else 1. */
export function readPage(params: URLSearchParams): number {
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  return Number.isFinite(page) && page > 1 ? page : 1;
}

/** `?role=student&page=2`: trimmed non-empty strings, numbers other than page 1. */
export function filtersQueryString(filters: UrlFilters): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (key === "page") {
      if (typeof value === "number" && value > 1) query.set("page", String(value));
    } else if (typeof value === "string") {
      if (value.trim()) query.set(key, value.trim());
    } else {
      query.set(key, String(value));
    }
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

/** Whether the browser is still on `pathname` (window.location's copy may be percent-encoded). */
function isCurrentPath(pathname: string): boolean {
  const here = window.location.pathname;
  if (here === pathname) return true;
  try {
    return decodeURIComponent(here) === pathname;
  } catch {
    return false;
  }
}

/**
 * The current filters, read (and validated) by `read`, and a setter. Changing
 * any filter but `page` goes back to page 1.
 *
 * The setter uses replaceState: useSearchParams updates without a server
 * round trip or a new history entry per keystroke. It starts from
 * window.location, which replaceState updates at once, so two quick changes
 * (a debounced search, then a role) don't overwrite each other.
 *
 * Once the browser has left this page (a link was followed while a debounced
 * search was still pending), the setter does nothing: writing this page's
 * path back would cancel the navigation.
 */
export function useUrlFilters<F extends UrlFilters>(read: (params: URLSearchParams) => F) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = read(new URLSearchParams(searchParams.toString()));

  const setFilters = useCallback(
    (changes: Partial<F>) => {
      if (!isCurrentPath(pathname)) {
        return;
      }
      const merged = { ...read(new URLSearchParams(window.location.search)), ...changes };
      const next = "page" in changes ? merged : { ...merged, page: 1 };
      window.history.replaceState(null, "", `${pathname}${filtersQueryString(next)}`);
    },
    [read, pathname],
  );

  return { filters, setFilters };
}
