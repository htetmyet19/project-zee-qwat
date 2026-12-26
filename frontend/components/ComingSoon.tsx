// Page body for a section that is in the navigation but not built yet.

import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";

export function ComingSoon({ title }: { title: string }) {
  const t = useTranslations("comingSoon");

  return (
    <section className="rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
      <div className="flex items-center gap-(--space-3)">
        <h1 className="text-(length:--font-size-page) font-semibold">{title}</h1>
        <Badge variant="secondary" className="bg-(--neutral-bg) font-normal text-(--neutral)">
          {t("badge")}
        </Badge>
      </div>
      <p className="mt-(--space-2) text-muted-foreground">{t("description", { section: title })}</p>
    </section>
  );
}
