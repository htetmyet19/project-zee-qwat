"use client";

// Stand-in home page for a portal another team is building. Each team
// replaces its app/<portal>/page.tsx with the real portal.

import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { logout, useMe } from "@/services/auth";

export type PlaceholderPortal = "finance" | "faculty" | "students" | "parents";

export function PortalPlaceholder({ portal }: { portal: PlaceholderPortal }) {
  const t = useTranslations("portal");
  const tApp = useTranslations("app");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const portalName = t(`names.${portal}`);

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
    <main className="flex flex-1 items-center justify-center p-(--space-6)">
      <div className="w-full max-w-md rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
        <p className="text-(length:--font-size-section) font-semibold text-primary">{tApp("name")}</p>
        <h1 className="mt-(--space-4) text-(length:--font-size-page) font-semibold">
          {t("title", { portal: portalName })}
        </h1>
        {/* Reserve the line while /api/auth/me/ loads so the card doesn't jump. */}
        <p className="mt-(--space-2) min-h-[1.5em]">{me ? t("greeting", { name: me.full_name }) : null}</p>
        <p className="mt-(--space-2) text-muted-foreground">{t("inProgress", { module: portalName })}</p>

        {logoutFailed && (
          <p role="alert" className="mt-(--space-4) rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
            {t("logoutFailed")}
          </p>
        )}

        <Button variant="outline" className="mt-(--space-6)" onClick={handleLogout} disabled={loggingOut}>
          <LogOut aria-hidden />
          {loggingOut ? t("loggingOut") : t("logout")}
        </Button>
      </div>
    </main>
  );
}
