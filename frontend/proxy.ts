// Next 16 request interception (formerly middleware.ts). Runs before every
// page request: asks Django who is signed in, then applies decideRedirect.
// This is an optimistic check for navigation only; Django still enforces
// authentication and permissions on every API call.

import { type NextRequest, NextResponse } from "next/server";

import { decideRedirect } from "@/lib/route-guard";
import type { Me } from "@/types/api";

async function fetchMe(request: NextRequest): Promise<Pick<Me, "role"> | null> {
  const cookie = request.headers.get("cookie");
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
    // Backend unreachable: treat as signed out. /login is never redirected
    // for a signed-out user, so this can't loop.
    console.error("proxy: could not reach the backend to check the session", error);
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const target = decideRedirect(request.nextUrl.pathname, await fetchMe(request));
  return target === null ? NextResponse.next() : NextResponse.redirect(new URL(target, request.url));
}

export const config = {
  // Every path except the API (rewritten to Django), Next internals, and
  // static files (anything ending in a file extension, e.g. favicon.ico).
  matcher: ["/((?!api/|api$|_next/|.*\\.\\w+$).*)"],
};
