import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ComingSoon } from "@/components/ComingSoon";
import { ADMIN_NAV } from "@/lib/admin-nav";

// Every admin section without its own route yet. Sections that get a folder
// (e.g. app/admin/users/) take precedence over this dynamic segment.
export default async function AdminSectionPage({ params }: PageProps<"/admin/[section]">) {
  const { section } = await params;
  const item = ADMIN_NAV.find((navItem) => navItem.href === `/admin/${section}`);
  if (!item) {
    notFound();
  }
  const t = await getTranslations("nav");
  return <ComingSoon title={t(item.key)} />;
}
