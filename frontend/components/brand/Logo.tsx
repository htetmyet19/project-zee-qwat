// The ZeeQwat owl outline mark, copied path-for-path from the `owl` sketch in
// the repo-root index.html theme chooser. The full poster logo (with text) is
// kept in docs/design/zeeqwat-logo.jpg; the app shows only this mark, usually
// inside the <Brand> lockup.
//
// Outline and beak use --brand-primary, the eyes --highlight. next-intl's
// useTranslations works in both Server Components (non-async) and Client
// Components, so this renders in either.

import { cn } from "cn";
import { useTranslations } from "next-intl";

/** viewBox is 304×194, so width = height × 1.58 (as in the sketch). */
const ASPECT = 1.58;

export function Logo({
  height,
  decorative = false,
  className,
}: {
  height: number;
  /** Hide from screen readers when the brand name is shown next to the mark. */
  decorative?: boolean;
  className?: string;
}) {
  const t = useTranslations("brand");
  const a11y = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": t("logoAlt") };

  return (
    <svg
      {...a11y}
      width={Math.round(height * ASPECT)}
      height={height}
      viewBox="182 68 304 194"
      fill="none"
      stroke="currentColor"
      strokeWidth={10}
      strokeLinejoin="round"
      className={cn("shrink-0 text-(--brand-primary)", className)}
    >
      <path d="M190 78L334 126 478 78 432 200 334 254 238 200z" />
      <path strokeWidth={7} d="M190 78L280 180 334 222 388 180 478 78M280 180L334 126 388 180" />
      <path stroke="none" fill="currentColor" d="M318 174h32l-16 21z" />
      <path stroke="none" fill="var(--highlight)" d="M257 134q32-2 36 20-28 8-36-20zM411 134q-32-2-36 20 28 8 36-20z" />
    </svg>
  );
}
