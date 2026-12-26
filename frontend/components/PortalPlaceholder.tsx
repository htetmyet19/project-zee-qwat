"use client";

// Stand-in home page for a portal another team is building. Each team
// replaces its app/<portal>/page.tsx with the real portal.

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";

import { Brand } from "@/components/brand/Brand";
import { Button } from "@/components/ui/button";
import { useLogout } from "@/hooks/use-logout";
import { useMe } from "@/services/auth";

export type PlaceholderPortal = "finance" | "faculty" | "students" | "parents";

export function PortalPlaceholder({ portal }: { portal: PlaceholderPortal }) {
  const t = useTranslations("portal");
  const tLogout = useTranslations("logout");
  const { data: me } = useMe();
  const { logout, loggingOut, failed } = useLogout();
  const portalName = t(`names.${portal}`);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-(--space-6) p-(--space-6)">
      <Brand markHeight={32} textClassName="text-(length:--font-size-section)" />
      <div className="w-full max-w-md rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
        <h1 className="text-(length:--font-size-page) font-semibold">
          {t("title", { portal: portalName })}
        </h1>
        {/* Reserve the line while /api/auth/me/ loads so the card doesn't jump. */}
        <p className="mt-(--space-2) min-h-[1.5em]">{me ? t("greeting", { name: me.full_name }) : null}</p>
        <p className="mt-(--space-2) text-muted-foreground">{t("inProgress", { module: portalName })}</p>

        {failed && (
          <p role="alert" className="mt-(--space-4) rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
            {tLogout("failed")}
          </p>
        )}

        <Button variant="outline" className="mt-(--space-6)" onClick={logout} disabled={loggingOut}>
          <LogOut aria-hidden />
          {loggingOut ? tLogout("inProgress") : tLogout("action")}
        </Button>
      </div>
    </main>
  );
}
