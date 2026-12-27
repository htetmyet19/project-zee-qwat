// Session auth against Django's /api/auth/ endpoints (through the Next proxy).

import { useQuery } from "@tanstack/react-query";

import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import type { Me } from "@/types/api";

export const ME_QUERY_KEY = ["me"] as const;

/** Throws `ApiError` 400 (bad credentials) or 429 (locked out), each with `detail`. */
export function login(email: string, password: string): Promise<Me> {
  return apiFetch<Me>("/api/auth/login/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function logout(): Promise<void> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  await apiFetch<void>("/api/auth/logout/", { method: "POST" });
}

/** The signed-in user. Errors with `ApiError` 401 when signed out (handled globally in app/providers.tsx). */
export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: () => apiFetch<Me>("/api/auth/me/"),
  });
}

/**
 * Sets the password of a pending account from its one-time activation link
 * (`/activate?uid=..&token=..`). Fetches a fresh CSRF cookie first: the
 * visitor is signed out and may never have loaded another page. Throws
 * `ApiError` 400 with `{"password": [msg, ...], "password_codes": [code, ...]}`
 * for a weak password (codes such as `password_too_short`), or `{"detail": msg}`
 * (or a DRF field error for a malformed link) when the link is invalid, used
 * or expired.
 */
export async function activateAccount(uid: string, token: string, password: string): Promise<void> {
  await ensureCsrf();
  await apiFetch<unknown>("/api/auth/activate/", {
    method: "POST",
    body: JSON.stringify({ uid, token, password }),
  });
}
