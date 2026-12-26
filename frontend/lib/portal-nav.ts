// Sidebars for the portals other teams are building. Each starts with just
// its home page; the team extends its list as it adds pages.

import { House } from "lucide-react";

import type { NavItem } from "@/lib/nav";

export type PlaceholderPortal = "finance" | "faculty" | "students" | "parents";

export const PORTAL_NAV: Record<PlaceholderPortal, NavItem[]> = {
  finance: [{ key: "home", href: "/finance", icon: House, built: true }],
  faculty: [{ key: "home", href: "/faculty", icon: House, built: true }],
  students: [{ key: "home", href: "/students", icon: House, built: true }],
  parents: [{ key: "home", href: "/parents", icon: House, built: true }],
};
