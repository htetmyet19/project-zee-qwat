// Sidebar navigation shared by every portal (Admin, Finance, Faculty, ...).
// Each portal defines its own NavItem list; the layout components only read it.

import type { LucideIcon } from "lucide-react";

export interface NavItem {
  /** Label key: the sidebar shows `nav.<key>` from messages/en.json. */
  key: string;
  href: string;
  icon: LucideIcon;
  /** `false` shows a "Soon" tag and the page renders Coming soon. */
  built: boolean;
  /** Optional heading above the first item of a group: `layout.navGroups.<group>`. */
  group?: string;
}

/**
 * The href of the item to highlight for `pathname`: the longest href that
 * matches it exactly or as a whole-segment prefix, so `/admin/users/42`
 * highlights `/admin/users`, not the portal home `/admin`.
 */
export function activeNavHref(items: readonly { href: string }[], pathname: string): string | null {
  let active: string | null = null;
  for (const { href } of items) {
    const matches = pathname === href || pathname.startsWith(`${href}/`);
    if (matches && (active === null || href.length > active.length)) {
      active = href;
    }
  }
  return active;
}
