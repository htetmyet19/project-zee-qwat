"use client";

// Top bar shared by every portal: breadcrumb on the left; search,
// notifications and the profile menu on the right.

import { Breadcrumb } from "@/components/layout/Breadcrumb";
import { HeaderSearch } from "@/components/layout/HeaderSearch";
import { NotificationsMenu } from "@/components/layout/NotificationsMenu";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import type { NavItem } from "@/lib/nav";

export function Header({ nav, portalName }: { nav: Pick<NavItem, "key" | "href">[]; portalName: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center justify-between gap-(--space-4) border-b bg-(--header) px-(--space-6)">
      <Breadcrumb nav={nav} portalName={portalName} />
      <div className="flex shrink-0 items-center gap-(--space-2)">
        <HeaderSearch />
        <NotificationsMenu />
        <ProfileMenu />
      </div>
    </header>
  );
}
