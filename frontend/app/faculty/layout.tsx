import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PORTAL_NAV } from "@/lib/portal-nav";

export default async function FacultyLayout({ children }: LayoutProps<"/faculty">) {
  const t = await getTranslations("portal.names");
  return (
    <DashboardLayout nav={PORTAL_NAV.faculty} portalName={t("faculty")}>
      {children}
    </DashboardLayout>
  );
}
