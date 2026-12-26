import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { FACULTY_NAV } from "@/app/faculty/_lib/nav";

export default async function FacultyLayout({ children }: LayoutProps<"/faculty">) {
  const t = await getTranslations("portal.names");
  return (
    <DashboardLayout nav={FACULTY_NAV} portalName={t("faculty")}>
      {children}
    </DashboardLayout>
  );
}
