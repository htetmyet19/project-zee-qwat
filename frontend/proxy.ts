// Next 16 request interception (formerly middleware.ts). Runs before every
// page request: asks Django who is signed in, then applies decideRedirect.
// This is an optimistic check for navigation only; Django still enforces
// authentication and permissions on every API call.

import { type NextRequest, NextResponse } from "next/server";

import { decideRedirect } from "@/lib/route-guard";
import { fetchMeWithCookie } from "@/lib/server-me";

export async function proxy(request: NextRequest) {
  const me = await fetchMeWithCookie(request.headers.get("cookie"));
  const target = decideRedirect(request.nextUrl.pathname, me);
  return target === null ? NextResponse.next() : NextResponse.redirect(new URL(target, request.url));
}

export const config = {
  // Every path except the API (rewritten to Django), Next internals, and
  // static files (anything ending in a file extension, e.g. favicon.ico).
  matcher: ["/((?!api/|api$|_next/|.*\\.\\w+$).*)"],
};
