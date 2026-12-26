"use client";

// Bell with an honest empty state. There is no shared notifications API yet; a
// portal that has something to tell passes its own items.

import { Bell, BellOff } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type NotificationItem = { key: string; text: string; detail?: string; href: string };

export function NotificationsMenu({ items = [] }: { items?: NotificationItem[] }) {
  const t = useTranslations("layout.notifications");
  const format = useFormatter();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const count = format.number(items.length);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={items.length ? t("labelCount", { count }) : t("label")}
          className="relative size-(--button-height) rounded-(--button-radius)"
        >
          <Bell aria-hidden className="size-5" />
          {items.length > 0 && (
            <span
              aria-hidden
              className="absolute top-0 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-(--error) px-(--space-1) text-(length:--font-size-caption) leading-none font-semibold text-(--on-primary)"
            >
              {count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-labelledby={titleId} className="w-80 gap-(--space-3) p-(--space-4)">
        <h2 id={titleId} className="font-semibold">
          {t("label")}
        </h2>
        {items.length > 0 ? (
          <ul className="-mx-(--space-2) max-h-96 overflow-y-auto">
            {items.map(({ key, text, detail, href }) => (
              <li key={key}>
                <Link
                  href={href}
                  prefetch={false}
                  onClick={() => setOpen(false)}
                  className="block rounded-(--button-radius) p-(--space-2) outline-none hover:bg-(--hover-bg) focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="block font-medium">{text}</span>
                  {detail && <span className="block text-muted-foreground">{detail}</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-(--space-2) py-(--space-4) text-center">
            <BellOff aria-hidden className="size-6 text-muted-foreground" />
            <p className="font-medium">{t("empty")}</p>
            <p className="text-muted-foreground">{t("emptyHint")}</p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
