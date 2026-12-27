"use client";

// Bell with an honest empty state; there is no notifications API yet, so no
// badge and no items.

import { Bell, BellOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function NotificationsMenu() {
  const t = useTranslations("layout.notifications");
  const titleId = useId();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("label")} className="size-(--button-height) rounded-(--button-radius)">
          <Bell aria-hidden className="size-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-labelledby={titleId} className="w-80 gap-(--space-3) p-(--space-4)">
        <h2 id={titleId} className="font-semibold">
          {t("label")}
        </h2>
        <div className="flex flex-col items-center gap-(--space-2) py-(--space-4) text-center">
          <BellOff aria-hidden className="size-6 text-muted-foreground" />
          <p className="font-medium">{t("empty")}</p>
          <p className="text-muted-foreground">{t("emptyHint")}</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
