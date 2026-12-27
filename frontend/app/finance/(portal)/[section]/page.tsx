import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ComingSoon } from "@/components/ComingSoon";
import { FINANCE_NAV } from "@/lib/finance/nav";

// The pages that wait for records of the Admin module (salaries need the staff).
// A section with its own folder takes precedence over this one.
export default async function FinanceSectionPage({ params }: PageProps<"/finance/[section]">) {
  const { section } = await params;
  const item = FINANCE_NAV.find((navItem) => navItem.href === `/finance/${section}` && !navItem.built);
  if (!item) {
    notFound();
  }
  const t = await getTranslations("nav");
  return <ComingSoon title={t(item.key)} />;
}
