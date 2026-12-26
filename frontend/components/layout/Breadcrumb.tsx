"use client";

import { cn } from "cn";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { breadcrumbFor } from "@/lib/breadcrumb";
import type { NavItem } from "@/lib/nav";

/**
 * "Admin / Users": the portal name, then the active nav item's label (and its
 * sub-page's, e.g. "Admin / Users / Audit log"). Below
 * md only the current page is shown, and it truncates.
 */
export function Breadcrumb({
  nav,
  portalName,
}: {
  nav: Pick<NavItem, "key" | "href" | "subPages">[];
  portalName: string;
}) {
  const t = useTranslations();
  const crumbs = breadcrumbFor(usePathname(), nav, portalName, (key) => t(`nav.${key}`));

  return (
    <nav aria-label={t("layout.breadcrumb")} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-(--space-2)">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${i}:${crumb}`} className={cn("items-center gap-(--space-2)", last ? "flex min-w-0" : "hidden shrink-0 md:flex")}>
              {i > 0 && (
                <span aria-hidden className="hidden text-muted-foreground md:inline">
                  /
                </span>
              )}
              <span
                aria-current={last ? "page" : undefined}
                title={crumb}
                className={cn("truncate", last ? "font-semibold" : "text-muted-foreground")}
              >
                {crumb}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
