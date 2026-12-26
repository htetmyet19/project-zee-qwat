import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PORTAL_NAV } from "@/lib/portal-nav";

export default async function FinanceLayout({ children }: LayoutProps<"/finance">) {
  const t = await getTranslations("portal.names");
  return (
    <DashboardLayout nav={PORTAL_NAV.finance} portalName={t("finance")}>
      {children}
    </DashboardLayout>
  );
}
