// The header breadcrumb: the portal name, then the active nav item's label.

import { activeNavHref, activeSubPage, type NavItem } from "@/lib/nav";

/**
 * `["Admin", "Users"]` for `/admin/users/5`, `["Admin", "Dashboard"]` for
 * `/admin`, `["Admin", "Users", "Audit log"]` for a sub-page filed under
 * Users; just `["Admin"]` when no nav item matches the path.
 *
 * Matching is by whole segments (`activeNavHref`), except that an item other
 * items live under (the portal home, `/admin`) only counts on an exact match:
 * `/admin/nope` is not the Dashboard.
 */
export function breadcrumbFor(
  pathname: string,
  nav: readonly Pick<NavItem, "key" | "href" | "subPages">[],
  portalLabel: string,
  labelFor: (key: string) => string,
): string[] {
  const href = activeNavHref(nav, pathname);
  const item = nav.find((i) => i.href === href);
  if (!item) {
    return [portalLabel];
  }
  const sub = activeSubPage(item, pathname);
  if (sub) {
    return [portalLabel, labelFor(item.key), labelFor(sub.key)];
  }
  const isParent = nav.some((i) => i.href.startsWith(`${item.href}/`));
  if (isParent && pathname !== item.href) {
    return [portalLabel];
  }
  return [portalLabel, labelFor(item.key)];
}
