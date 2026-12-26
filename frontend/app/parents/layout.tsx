import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PORTAL_NAV } from "@/lib/portal-nav";

export default async function ParentsLayout({ children }: LayoutProps<"/parents">) {
  const t = await getTranslations("portal.names");
  return (
    <DashboardLayout nav={PORTAL_NAV.parents} portalName={t("parents")}>
      {children}
    </DashboardLayout>
  );
}
