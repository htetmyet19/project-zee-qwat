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
  /**
   * Pages outside `href` that belong to this item, e.g. `/admin/audit-log`
   * under Users: they keep the item active and add their own breadcrumb,
   * labelled `nav.<key>`.
   */
  subPages?: NavSubPage[];
}

export interface NavSubPage {
  key: string;
  href: string;
}

function isUnder(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The sub-page of `item` that `pathname` is on, if any. */
export function activeSubPage(item: { subPages?: NavSubPage[] }, pathname: string): NavSubPage | null {
  return item.subPages?.find((sub) => isUnder(pathname, sub.href)) ?? null;
}

/**
 * The href of the item to highlight for `pathname`: the item whose href (or
 * sub-page href) is the longest exact or whole-segment-prefix match, so
 * `/admin/users/42` highlights `/admin/users`, not the portal home `/admin`,
 * and `/admin/audit-log` highlights Users, the item it is filed under.
 */
export function activeNavHref(
  items: readonly { href: string; subPages?: NavSubPage[] }[],
  pathname: string,
): string | null {
  let active: string | null = null;
  let longest = -1;
  for (const item of items) {
    for (const href of [item.href, ...(item.subPages ?? []).map((sub) => sub.href)]) {
      if (isUnder(pathname, href) && href.length > longest) {
        active = item.href;
        longest = href.length;
      }
    }
  }
  return active;
}
