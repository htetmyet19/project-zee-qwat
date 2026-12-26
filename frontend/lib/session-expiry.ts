// What to do when an API call says the session is gone (Django answers 401
// for "not signed in"; 403 means signed in but not allowed). Used by the
// global TanStack Query error handler in app/providers.tsx.

import { ApiError } from "@/lib/api";

// Pages a signed-out user is meant to be on. Redirecting from them would loop.
const PUBLIC_PATHS = ["/login", "/activate"];

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/**
 * Where to send a user whose session expired on `pathname` + `search`
 * (`search` as in `location.search`: "" or "?a=1"), or `null` to stay put.
 */
export function loginRedirectFor(pathname: string, search: string): string | null {
  if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return null;
  }
  return `/login?next=${encodeURIComponent(pathname + search)}`;
}
