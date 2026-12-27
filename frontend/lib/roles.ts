// Which portal each role lives in. Shared by the proxy (server) and the login
// page (browser), so keep it free of server- or browser-only imports.

import type { Role, SchoolRole } from "@/types/api";

export type PortalRole = Exclude<Role, "super_admin">;

/** Roles a school admin can assign, in display order (backend `SCHOOL_ROLES`). */
export const SCHOOL_ROLES = [
  "school_admin",
  "finance",
  "faculty",
  "student",
  "parent",
] as const satisfies readonly SchoolRole[];

export const PORTAL_PATHS: Record<PortalRole, string> = {
  school_admin: "/admin",
  finance: "/finance",
  faculty: "/faculty",
  student: "/students",
  parent: "/parents",
};

const DEFAULT_DJANGO_ADMIN_URL = "http://localhost:8000/django-admin/";

/** Where a role lands after login. `super_admin` uses Django admin, an absolute URL. */
export function roleHome(role: Role): string {
  if (role === "super_admin") {
    return process.env.NEXT_PUBLIC_DJANGO_ADMIN_URL ?? DEFAULT_DJANGO_ADMIN_URL;
  }
  return PORTAL_PATHS[role];
}

/** The role whose portal contains `pathname`, matching whole path segments only. */
export function portalForPath(pathname: string): Role | null {
  for (const [role, path] of Object.entries(PORTAL_PATHS) as [PortalRole, string][]) {
    if (pathname === path || pathname.startsWith(`${path}/`)) {
      return role;
    }
  }
  return null;
}

// Backslashes and control characters can turn a path into another origin once
// a browser parses it (`/\evil.example`, `/\t/evil.example`).
const UNSAFE_CHARS = /[\\\u0000-\u001f\u007f]/;

/**
 * The post-login destination: `next` if it is a same-origin path inside the
 * role's own portal, otherwise the role's home. Prevents open redirects.
 */
export function safeNext(next: string | null, role: Role): string {
  if (next === null || !next.startsWith("/") || next.startsWith("//") || UNSAFE_CHARS.test(next)) {
    return roleHome(role);
  }
  const pathname = next.split(/[?#]/, 1)[0];
  return portalForPath(pathname) === role ? next : roleHome(role);
}
