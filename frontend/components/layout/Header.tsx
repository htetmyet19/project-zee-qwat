"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useLogout } from "@/hooks/use-logout";
import { useMe } from "@/services/auth";

export function Header() {
  const t = useTranslations();
  const { data: me } = useMe();
  const { logout, loggingOut, failed } = useLogout();

  return (
    <header className="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center justify-between gap-(--space-4) border-b bg-(--header) px-(--space-6)">
      <p className="truncate font-semibold">{me?.school?.name}</p>
      <div className="flex shrink-0 items-center gap-(--space-4)">
        {failed && (
          <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-1) text-(--error)">
            {t("logout.failed")}
          </p>
        )}
        {me && (
          <div className="text-right leading-tight">
            <p className="font-medium">{me.full_name}</p>
            <p className="text-(length:--font-size-caption) text-muted-foreground">{t(`roles.${me.role}`)}</p>
          </div>
        )}
        <Button variant="outline" onClick={logout} disabled={loggingOut}>
          <LogOut aria-hidden />
          {loggingOut ? t("logout.inProgress") : t("logout.action")}
        </Button>
      </div>
    </header>
  );
}
