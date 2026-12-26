import { redirect } from "next/navigation";

import { Card } from "./_components/Card";
import { PortalShell } from "./_components/PortalShell";
import { getChildren } from "./_lib/data";
import { getText } from "./_lib/format";

/** Login lands here: open the first linked child's dashboard. */
export default async function ParentsPage() {
  const [firstChild] = await getChildren();
  if (firstChild) {
    redirect(`/parents/${firstChild.id}`);
  }
  const { t } = await getText();

  return (
    <PortalShell>
      <Card title={t("noChildren.title")} className="max-w-xl">
        <p className="text-muted-foreground">{t("noChildren.description")}</p>
      </Card>
    </PortalShell>
  );
}
