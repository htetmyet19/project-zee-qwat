"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Logo } from "@/components/brand/Logo";
import { Badge } from "@/components/ui/badge";
import { activeNavHref, type NavItem } from "@/lib/nav";

/** A NavItem whose icon is already rendered (icon components can't cross from server to client). */
export type SidebarItem = Omit<NavItem, "icon"> & { icon: ReactNode };

export function Sidebar({ items, portalName }: { items: SidebarItem[]; portalName: string }) {
  const t = useTranslations();
  const activeHref = activeNavHref(items, usePathname());

  // The logo stands alone (it already carries the name); the portal name
  // labels the sidebar for screen readers.
  return (
    <aside
      aria-label={portalName}
      className="sticky top-0 flex h-svh w-(--sidebar-width) shrink-0 flex-col border-r bg-sidebar"
    >
      <div className="flex shrink-0 justify-center border-b px-(--space-6) py-(--space-4)">
        <Logo size={112} className="rounded-(--card-radius)" />
      </div>
      <nav aria-label={t("layout.mainNav")} className="flex-1 overflow-y-auto p-(--space-3)">
        <ul className="flex flex-col gap-(--space-1)">
          {items.map((item) => {
            const active = item.href === activeHref;
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-(--button-height) items-center gap-(--space-3) rounded-(--button-radius) px-(--space-3) outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "bg-(--active-bg) font-medium text-(--active-text)"
                      : "text-muted-foreground hover:bg-(--hover-bg) hover:text-foreground",
                  )}
                >
                  {item.icon}
                  <span className="flex-1 truncate">{t(`nav.${item.key}`)}</span>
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
    </aside>
  );
}
