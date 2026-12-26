import { DashboardLayout } from "@/components/layout/DashboardLayout";

import { ChildSelector } from "../_components/ChildSelector";
import { getChild, getChildren } from "../_lib/data";
import { t } from "../_lib/format";
import { parentsNav } from "../_lib/nav";

// Pages below check the child again through _lib/data.ts: a layout doesn't
// re-render on every navigation, so it can't be the only check.
export default async function ChildLayout({ children, params }: LayoutProps<"/parents/[childId]">) {
  const { childId } = await params;
  const child = await getChild(childId);
  const options = (await getChildren()).map(({ id, name }) => ({ id, name }));

  return (
    <DashboardLayout nav={parentsNav(child.id)} portalName={t("portalName")}>
      {/* @container: pages adapt to the space left beside the sidebar, not to the screen. */}
      <div className="@container mx-auto w-full max-w-6xl">
        <div className="mb-(--space-6) flex flex-wrap items-center gap-x-(--space-4) gap-y-(--space-2)">
          <ChildSelector label={t("childSelector.label")} options={options} selectedId={child.id} />
          <p className="text-muted-foreground">
            {t("childSelector.class", { grade: child.grade, section: child.section })}
          </p>
        </div>
        {children}
      </div>
    </DashboardLayout>
  );
}
