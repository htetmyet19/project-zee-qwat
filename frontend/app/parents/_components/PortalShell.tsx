import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PORTAL_NAV } from "@/lib/portal-nav";

import { parentsNav } from "../_lib/nav";

import { SampleDataBadge } from "./StatusBadge";

/**
 * The shared layout with the Parents sidebar. It lives here, not in
 * parents/layout.tsx, because the sidebar links need the child's ID. Without a
 * child there is only the Home link.
 */
export async function PortalShell({
  childId,
  toolbar,
  children,
}: {
  childId?: string;
  /** Sits above the page, beside the "Sample data" label. */
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const t = await getTranslations("portal.names");

  return (
    <DashboardLayout nav={childId ? parentsNav(childId) : PORTAL_NAV.parents} portalName={t("parents")}>
      {/* @container: pages adapt to the space left beside the sidebar, not to the screen. */}
      <div className="@container mx-auto w-full max-w-6xl">
        <div className="mb-(--space-6) flex flex-wrap items-center gap-x-(--space-4) gap-y-(--space-2)">
          {toolbar}
          <SampleDataBadge className="ml-auto" />
        </div>
        {children}
      </div>
    </DashboardLayout>
  );
}
