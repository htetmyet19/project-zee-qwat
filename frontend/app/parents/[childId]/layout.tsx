import { ChildSelector } from "../_components/ChildSelector";
import { PortalShell } from "../_components/PortalShell";
import { getChild, getChildren } from "../_lib/data";
import { getText } from "../_lib/format";

// Pages below check the child again through _lib/data.ts: a layout doesn't
// re-render on every navigation, so it can't be the only check.
export default async function ChildLayout({ children, params }: LayoutProps<"/parents/[childId]">) {
  const { childId } = await params;
  const child = await getChild(childId);
  const options = (await getChildren()).map(({ id, name }) => ({ id, name }));
  const { t } = await getText();

  return (
    <PortalShell
      childId={child.id}
      toolbar={
        <>
          <ChildSelector label={t("childSelector.label")} options={options} selectedId={child.id} />
          <p className="text-muted-foreground">
            {t("childSelector.class", { grade: child.grade, section: child.section })}
          </p>
        </>
      }
    >
      {children}
    </PortalShell>
  );
}
