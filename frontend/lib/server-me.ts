// Server-side "who is signed in" check, shared by proxy.ts (redirects) and
// DashboardLayout (seeding the ["me"] query), so both decide the same way.
// Forwards the browser's cookie header straight to Django.

import type { Me } from "@/types/api";

/** The signed-in user, or `null` if signed out or the backend is unreachable. */
export async function fetchMeWithCookie(cookie: string | null): Promise<Me | null> {
  if (!cookie) {
    return null;
  }
  try {
    const response = await fetch(`${process.env.BACKEND_URL}/api/auth/me/`, {
      headers: { cookie, accept: "application/json" },
      cache: "no-store",
    });
    return response.status === 200 ? ((await response.json()) as Me) : null;
  } catch (error) {
    // Treated as signed out. /login is never redirected for a signed-out
    // user, so the proxy can't loop; pages fall back to the browser fetch.
    console.error("could not reach the backend to check the session", error);
    return null;
  }
}
