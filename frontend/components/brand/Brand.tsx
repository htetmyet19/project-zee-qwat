// Horizontal lockup: the owl mark with the name "ZeeQwat" beside it. The text
// names the brand, so the mark is decorative here (no double announcement).

import { cn } from "cn";
import { useTranslations } from "next-intl";

import { Logo } from "@/components/brand/Logo";

export function Brand({
  markHeight,
  textClassName,
  className,
}: {
  markHeight: number;
  /** Font size for the name, e.g. "text-(length:--font-size-section)". */
  textClassName: string;
  className?: string;
}) {
  const t = useTranslations("brand");

  return (
    <span className={cn("inline-flex items-center gap-(--space-2)", className)}>
      <Logo height={markHeight} decorative />
      <span className={cn("font-semibold text-(--brand-dark)", textClassName)}>{t("name")}</span>
    </span>
  );
}
