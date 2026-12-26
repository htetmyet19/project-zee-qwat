import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PORTAL_NAV } from "@/lib/portal-nav";

export default async function StudentsLayout({ children }: LayoutProps<"/students">) {
  const t = await getTranslations("portal.names");
  return (
    <DashboardLayout nav={PORTAL_NAV.students} portalName={t("students")}>
      {children}
    </DashboardLayout>
  );
}
