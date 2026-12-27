import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";

import { FinanceProviders } from "@/components/finance/FinanceProviders";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { FINANCE_NAV } from "@/lib/finance/nav";
import { navFor } from "@/lib/finance/positions";
import { fetchPosition } from "@/lib/finance/server-position";

export default async function FinanceLayout({ children }: LayoutProps<"/finance">) {
  const t = await getTranslations("portal.names");
  const position = await fetchPosition((await headers()).get("cookie"));
  return (
    <DashboardLayout nav={navFor(FINANCE_NAV, position)} portalName={t("finance")}>
      <FinanceProviders>{children}</FinanceProviders>
    </DashboardLayout>
  );
}
