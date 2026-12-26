// Sidebar links and child-aware URLs: /parents/<childId>/<section>.

import { LayoutDashboard } from "lucide-react";

import type { NavItem } from "@/lib/nav";

export function parentsNav(childId: string): NavItem[] {
  return [{ key: "dashboard", href: `/parents/${childId}`, icon: LayoutDashboard, built: true }];
}

/**
 * The same section for another child. Deeper pages (such as one receipt) belong
 * to the old child, so they fall back to their section.
 */
export function pathForChild(pathname: string, childId: string): string {
  const section = pathname.split("/")[3];
  return section ? `/parents/${childId}/${section}` : `/parents/${childId}`;
}
