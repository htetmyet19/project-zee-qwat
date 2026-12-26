"use client";

// "English | မြန်မာ" toggle, in the top bar and on pages without it (the login page).

import { cn } from "cn";
import { useLocale, useTranslations } from "next-intl";
import { Fragment, useOptimistic, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useChangeLocale } from "@/hooks/use-change-locale";
import { LANGUAGES } from "@/lib/locale";

export function LanguageSwitch({ className }: { className?: string }) {
  const t = useTranslations("language");
  // The choice shows at once; the page follows when the server has rendered it.
  const [current, setCurrent] = useOptimistic<string>(useLocale());
  const [switching, startSwitch] = useTransition();
  const changeLocale = useChangeLocale();

  return (
    <div role="group" aria-label={t("label")} aria-busy={switching} className={cn("flex items-center gap-(--space-1)", className)}>
      {LANGUAGES.map(({ locale, label }, i) => {
        const selected = locale === current;
        return (
          <Fragment key={locale}>
            {i > 0 && (
              <span aria-hidden className="text-muted-foreground">
                |
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              lang={locale}
              aria-pressed={selected}
              onClick={() =>
                startSwitch(() => {
                  setCurrent(locale);
                  changeLocale(locale);
                })
              }
              className={cn(selected ? "font-semibold text-foreground" : "font-normal text-muted-foreground")}
            >
              {t(label)}
            </Button>
          </Fragment>
        );
      })}
    </div>
  );
}
