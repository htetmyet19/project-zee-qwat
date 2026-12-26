"use client";

// Top bar shared by every portal: the menu button (below md) and breadcrumb
// on the left; search, language, notifications and the profile menu on the right.

import type { ReactNode } from "react";

import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Breadcrumb } from "@/components/layout/Breadcrumb";
import { HeaderSearch } from "@/components/layout/HeaderSearch";
import { MobileNav } from "@/components/layout/MobileNav";
import { NotificationsMenu } from "@/components/layout/NotificationsMenu";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import type { SidebarItem } from "@/components/layout/Sidebar";

export function Header({
  items,
  portalName,
  search = <HeaderSearch />,
  notifications = <NotificationsMenu />,
}: {
  items: SidebarItem[];
  portalName: string;
  search?: ReactNode;
  notifications?: ReactNode;
}) {
  const nav = items.map(({ key, href }) => ({ key, href }));

  return (
    <header className="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center justify-between gap-(--space-2) border-b bg-(--header) px-(--space-3) md:gap-(--space-4) md:px-(--space-6)">
      <div className="flex min-w-0 items-center gap-(--space-1)">
        <MobileNav items={items} portalName={portalName} />
        <Breadcrumb nav={nav} portalName={portalName} />
      </div>
      <div className="flex shrink-0 items-center gap-(--space-1) md:gap-(--space-2)">
        {search}
        {/* Phones have no room for it here, so there the profile menu offers the language. */}
        <LanguageSwitch className="hidden md:flex" />
        {notifications}
        <ProfileMenu />
      </div>
    </header>
  );
}
