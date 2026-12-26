"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { logout, useMe } from "@/services/auth";

export function Header() {
  const t = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutFailed(false);
    try {
      await logout();
    } catch {
      setLoggingOut(false);
      setLogoutFailed(true);
      return;
    }
    queryClient.clear();
    router.replace("/login");
  }

  return (
    <header className="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center justify-between gap-(--space-4) border-b bg-(--header) px-(--space-6)">
      <p className="truncate font-semibold">{me?.school?.name}</p>
      <div className="flex shrink-0 items-center gap-(--space-4)">
        {logoutFailed && (
          <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-1) text-(--error)">
            {t("layout.logoutFailed")}
          </p>
        )}
        {me && (
          <div className="text-right leading-tight">
            <p className="font-medium">{me.full_name}</p>
            <p className="text-(length:--font-size-caption) text-muted-foreground">{t(`roles.${me.role}`)}</p>
          </div>
        )}
        <Button variant="outline" onClick={handleLogout} disabled={loggingOut}>
          <LogOut aria-hidden />
          {loggingOut ? t("layout.loggingOut") : t("layout.logout")}
        </Button>
      </div>
    </header>
  );
}
