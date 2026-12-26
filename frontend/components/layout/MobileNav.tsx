"use client";

// Below the md breakpoint the sidebar is hidden; this menu button opens the
// same brand block and nav in a sheet from the left.

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { type SidebarItem, SidebarContent } from "@/components/layout/Sidebar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function MobileNav({ items, portalName }: { items: SidebarItem[]; portalName: string }) {
  const t = useTranslations("layout.menu");
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("open")}
          className="size-(--button-height) shrink-0 rounded-(--button-radius) md:hidden"
        >
          <Menu aria-hidden className="size-5" />
        </Button>
      </SheetTrigger>
      {/* The sheet is named by the portal, like the desktop sidebar; it has no description. */}
      <SheetContent
        side="left"
        closeLabel={t("close")}
        aria-describedby={undefined}
        className="w-(--sidebar-width) gap-0 bg-sidebar p-0 data-[side=left]:w-(--sidebar-width)"
      >
        <SheetTitle className="sr-only">{portalName}</SheetTitle>
        <SidebarContent items={items} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
