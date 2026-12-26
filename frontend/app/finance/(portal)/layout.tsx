import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";

import { FinanceProviders } from "@/components/finance/FinanceProviders";
import { FinanceBell, FinanceSearch } from "@/components/finance/HeaderTools";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { navFor } from "@/lib/finance/positions";
import { fetchPosition } from "@/lib/finance/server-position";
import { PORTAL_NAV } from "@/lib/portal-nav";

export default async function FinanceLayout({ children }: LayoutProps<"/finance">) {
  const t = await getTranslations("portal.names");
  const position = await fetchPosition((await headers()).get("cookie"));
  return (
    <DashboardLayout nav={navFor(PORTAL_NAV.finance, position)} portalName={t("finance")} search={<FinanceSearch />} notifications={<FinanceBell />}>
      <FinanceProviders>{children}</FinanceProviders>
    </DashboardLayout>
  );
}
