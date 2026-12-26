// The redirect rules applied by proxy.ts to every page request.

import { canOpenPortal, portalForPath, roleHome } from "@/lib/roles";
import type { Me } from "@/types/api";

const LOGIN_PATH = "/login";

/**
 * Where to send a request for `pathname`, or `null` to let it through.
 * `me` is `null` when signed out. Never redirects a signed-out user away from
 * `/login`, so the rules can't loop.
 */
export function decideRedirect(pathname: string, me: Pick<Me, "role"> | null): string | null {
  if (pathname === "/") {
    return me ? roleHome(me.role) : LOGIN_PATH;
  }
  if (pathname === LOGIN_PATH) {
    return me ? roleHome(me.role) : null;
  }

  const portalRole = portalForPath(pathname);
  if (portalRole === null) {
    return null; // Public page (e.g. /activate) or a 404.
  }
  if (!me) {
    return `${LOGIN_PATH}?next=${encodeURIComponent(pathname)}`;
  }
  return canOpenPortal(me.role, portalRole) ? null : roleHome(me.role);
}
