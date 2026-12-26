import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ADMIN_NAV } from "@/lib/admin-nav";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const t = await getTranslations("admin");
  return (
    <DashboardLayout nav={ADMIN_NAV} portalName={t("portalName")}>
      {children}
    </DashboardLayout>
  );
}
