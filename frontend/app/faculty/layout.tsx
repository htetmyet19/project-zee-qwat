import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { FACULTY_NAV } from "@/lib/faculty-nav";

import { FacultyBell } from "./_components/FacultyBell";
import { FacultySearch } from "./_components/FacultySearch";

export default async function FacultyLayout({ children }: LayoutProps<"/faculty">) {
  const t = await getTranslations("portal.names");
  return (
    <DashboardLayout
      nav={FACULTY_NAV}
      portalName={t("faculty")}
      search={<FacultySearch />}
      notifications={<FacultyBell />}
    >
      {children}
    </DashboardLayout>
  );
}
