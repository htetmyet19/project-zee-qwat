"use client";

// Top bar shared by every portal: breadcrumb on the left; search,
// notifications and the profile menu on the right.

import { Breadcrumb } from "@/components/layout/Breadcrumb";
import { HeaderSearch } from "@/components/layout/HeaderSearch";
import { NotificationsMenu } from "@/components/layout/NotificationsMenu";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import type { NavItem } from "@/lib/nav";
import type { ReactNode } from "react";

export function Header({
  nav,
  portalName,
  menu,
  search,
  notifications,
}: {
  nav: Pick<NavItem, "key" | "href">[];
  portalName: string;
  /** Phone menu button, shown where the sidebar is hidden. */
  menu?: ReactNode;
  /** A working search box. On phones and tablets it takes the place of the breadcrumb. */
  search?: ReactNode;
  notifications?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center justify-between gap-(--space-2) border-b bg-(--header) md:gap-(--space-4) px-(--space-4) md:px-(--space-6)">
      <div className="flex min-w-0 items-center gap-(--space-2)">
        {menu}
        <div className={search ? "hidden min-w-0 lg:block" : "min-w-0"}>
          <Breadcrumb nav={nav} portalName={portalName} />
        </div>
      </div>
      {search && <div className="min-w-0 flex-1 lg:ml-auto lg:flex-none">{search}</div>}
      <div className="flex shrink-0 items-center gap-(--space-2)">
        {!search && <HeaderSearch />}
        {notifications ?? <NotificationsMenu />}
        <ProfileMenu />
      </div>
    </header>
  );
}
