import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ComingSoon } from "@/components/ComingSoon";
import { FACULTY_NAV } from "@/app/faculty/_lib/nav";

// Sections whose data no module provides yet. A section that gets its own
// folder takes precedence over this page.
export default async function FacultySectionPage({ params }: PageProps<"/faculty/[section]">) {
  const { section } = await params;
  const item = FACULTY_NAV.find((navItem) => navItem.href === `/faculty/${section}`);
  if (!item) {
    notFound();
  }
  const t = await getTranslations("nav");
  return <ComingSoon title={t(item.key)} />;
}
