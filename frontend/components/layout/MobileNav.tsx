"use client";

// Below the md breakpoint the sidebar is hidden and this button opens the
// same navigation in a dialog.

import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { type SidebarItem, SidebarNav } from "@/components/layout/Sidebar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function MobileNav({ items, portalName }: { items: SidebarItem[]; portalName: string }) {
  const t = useTranslations("layout");
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("openMenu")} className="size-11 md:hidden">
          <Menu aria-hidden className="size-5" />
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="top-0 left-0 flex h-svh w-(--sidebar-width) max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0"
      >
        <div className="flex h-(--header-height) shrink-0 items-center justify-between border-b px-(--space-4)">
          <DialogTitle className="text-(length:--font-size-section) font-semibold">{portalName}</DialogTitle>
          <DialogDescription className="sr-only">{t("mainNav")}</DialogDescription>
          <DialogClose asChild>
            <Button variant="ghost" size="icon" aria-label={t("closeMenu")} className="size-11">
              <X aria-hidden className="size-5" />
            </Button>
          </DialogClose>
        </div>
        <SidebarNav items={items} onNavigate={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
