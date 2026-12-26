import { getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { FACULTY_NAV } from "@/app/faculty/_lib/nav";

export default async function FacultyLayout({ children }: LayoutProps<"/faculty">) {
  const t = await getTranslations("portal.names");
  const sample = await getTranslations("faculty");
  return (
    <DashboardLayout nav={FACULTY_NAV} portalName={t("faculty")}>
      <p className="mb-(--space-4) w-fit rounded-(--button-radius) bg-(--neutral-bg) px-(--space-3) py-(--space-1) text-(length:--font-size-caption) text-(--neutral)">
        {sample("sampleData")}
      </p>
      {children}
    </DashboardLayout>
  );
}
