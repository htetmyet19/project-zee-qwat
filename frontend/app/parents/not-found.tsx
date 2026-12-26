import Link from "next/link";

import { Button } from "@/components/ui/button";

import { Card } from "./_components/Card";
import { PortalShell } from "./_components/PortalShell";
import { getChildren } from "./_lib/data";
import { getText } from "./_lib/format";

// Shown for a wrong URL and for a child who isn't linked to this parent. The
// message is the same for both, so it never confirms that a student exists.
export default async function ParentsNotFound() {
  const [firstChild] = await getChildren();
  const { t } = await getText();

  return (
    <PortalShell childId={firstChild?.id}>
      <Card title={t("notFound.title")} className="max-w-xl">
        <p className="text-muted-foreground">{t("notFound.description")}</p>
        <Button asChild className="mt-(--space-6)">
          <Link href="/parents">{t("notFound.back")}</Link>
        </Button>
      </Card>
    </PortalShell>
  );
}
