"use client";

// Stand-in home page for a portal another team is building. It renders inside
// the shared DashboardLayout (app/<portal>/layout.tsx), which provides the
// sidebar, brand and profile menu; each team replaces its app/<portal>/page.tsx
// with the real portal.

import { useTranslations } from "next-intl";

import type { PlaceholderPortal } from "@/lib/portal-nav";
import { useMe } from "@/services/auth";

export function PortalPlaceholder({ portal }: { portal: PlaceholderPortal }) {
  const t = useTranslations("portal");
  const { data: me } = useMe();
  const portalName = t(`names.${portal}`);

  return (
    <section className="max-w-xl rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
      <h1 className="text-(length:--font-size-page) font-semibold">{t("title", { portal: portalName })}</h1>
      {/* Reserve the line while /api/auth/me/ loads so the card doesn't jump. */}
      <p className="mt-(--space-2) min-h-[1.5em]">{me ? t("greeting", { name: me.full_name }) : null}</p>
      <p className="mt-(--space-2) text-muted-foreground">{t("inProgress", { module: portalName })}</p>
    </section>
  );
}
