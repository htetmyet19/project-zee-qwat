// The team's ZeeQwat logo, shown as-is. Design System v1: "The original
// company logo remains unchanged" — no recolouring, cropping or filters here.
// Callers round the corners via className (button radius for small sizes,
// card radius for large ones).

import Image from "next/image";
import { useTranslations } from "next-intl";

const LOGO_SRC = "/brand/zeeqwat-logo.jpg";

export function Logo({ size, priority = false, className }: { size: number; priority?: boolean; className?: string }) {
  const t = useTranslations("brand");

  return (
    <Image
      src={LOGO_SRC}
      alt={t("logoAlt")}
      width={size}
      height={size}
      // `priority` is deprecated in Next 16; `preload` is its replacement.
      preload={priority}
      className={className}
    />
  );
}
