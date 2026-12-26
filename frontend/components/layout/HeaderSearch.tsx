"use client";

// Disabled until user management brings something to search. Shown from the
// lg breakpoint: beside the 256 px sidebar, md leaves no room for it. A disabled
// input can't take focus, so the reason is given three ways: a "Soon" tag
// (visible to everyone), a tooltip on hover, and aria-describedby for
// screen readers.

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export function HeaderSearch() {
  const t = useTranslations("layout");
  const hintId = useId();

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div role="search" className="relative hidden w-60 lg:block">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-(--space-3) size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              disabled
              aria-label={t("search.label")}
              aria-describedby={hintId}
              placeholder={t("search.placeholder")}
              className="h-(--button-height) rounded-(--button-radius) pr-16 pl-9 disabled:border-border disabled:bg-(--neutral-bg) disabled:opacity-100"
            />
            <Badge
              aria-hidden
              variant="secondary"
              className="absolute top-1/2 right-(--space-2) -translate-y-1/2 bg-(--neutral-bg) font-normal text-(--neutral)"
            >
              {t("soon")}
            </Badge>
            <span id={hintId} className="sr-only">
              {t("search.unavailable")}
            </span>
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom">{t("search.unavailable")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
