import Link from "next/link";

import { Button } from "@/components/ui/button";

import { Card } from "./_components/Card";
import { useText } from "./_lib/format";

// Shown for a wrong URL and for a child who isn't linked to this parent. The
// message is the same for both, so it never confirms that a student exists.
export default function ParentsNotFound() {
  const { t } = useText();

  return (
    <main className="flex flex-1 flex-col items-center justify-center p-(--space-6)">
      <Card title={t("notFound.title")} className="w-full max-w-md">
        <p className="text-muted-foreground">{t("notFound.description")}</p>
        <Button asChild className="mt-(--space-6)">
          <Link href="/parents">{t("notFound.back")}</Link>
        </Button>
      </Card>
    </main>
  );
}
