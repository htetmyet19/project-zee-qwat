"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Brand } from "@/components/brand/Brand";
import { Badge } from "@/components/ui/badge";
import { activeNavHref, type NavItem } from "@/lib/nav";

/** A NavItem whose icon is already rendered (icon components can't cross from server to client). */
export type SidebarItem = Omit<NavItem, "icon"> & { icon: ReactNode };

export function Sidebar({ items, portalName }: { items: SidebarItem[]; portalName: string }) {
  // Brand lockup at the top, aligned with the nav icons (24 px in); the portal
  // name labels the sidebar for screen readers.
  return (
    <aside
      aria-label={portalName}
      className="sticky top-0 hidden h-svh w-(--sidebar-width) shrink-0 flex-col border-r bg-sidebar md:flex"
    >
      <div className="flex h-(--header-height) shrink-0 items-center border-b px-(--space-6)">
        <Brand markHeight={28} textClassName="text-(length:--font-size-section)" />
      </div>
      <SidebarNav items={items} />
    </aside>
  );
}

/** The nav list itself, shared by the sidebar and the phone menu (MobileNav). */
export function SidebarNav({ items, onNavigate }: { items: SidebarItem[]; onNavigate?: () => void }) {
  const t = useTranslations();
  const activeHref = activeNavHref(items, usePathname());

  return (
    <nav aria-label={t("layout.mainNav")} className="flex-1 overflow-y-auto p-(--space-3)">
      <ul className="flex flex-col gap-(--space-1)">
        {items.map((item, index) => {
          const active = item.href === activeHref;
          const startsGroup = item.group && item.group !== items[index - 1]?.group;
          return (
            <li key={item.key}>
              {startsGroup && (
                <p className="px-(--space-3) pt-(--space-3) pb-(--space-1) text-(length:--font-size-caption) font-semibold text-muted-foreground">
                  {t(`layout.navGroups.${item.group}`)}
                </p>
              )}
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center md:h-(--button-height) gap-(--space-3) rounded-(--button-radius) px-(--space-3) outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50",
                  active
                    ? "bg-(--active-bg) font-medium text-(--active-text)"
                    : "text-muted-foreground hover:bg-(--hover-bg) hover:text-foreground",
                )}
              >
                {item.icon}
                {/* Long (e.g. Burmese) labels truncate; the title shows the full text. */}
                <span className="flex-1 truncate" title={t(`nav.${item.key}`)}>
                  {t(`nav.${item.key}`)}
                </span>
                {!item.built && (
                  <Badge variant="secondary" className="bg-(--neutral-bg) font-normal text-(--neutral)">
                    {t("layout.soon")}
                  </Badge>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
