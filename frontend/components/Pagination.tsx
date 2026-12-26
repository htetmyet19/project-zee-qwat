"use client";

// Shared pager for DRF page-number lists: "21–40 of 45", "Page 2 of 3" and
// Previous / Next. Renders nothing when there are no rows.

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PaginationProps {
  /** 1-based current page. */
  page: number;
  /** Rows per page: `DRF_PAGE_SIZE` from lib/api.ts for the Django list APIs. */
  pageSize: number;
  /** Total rows (`count` from the API). */
  total: number;
  onPageChange: (page: number) => void;
  /** Disable the buttons, e.g. while the next page loads. */
  disabled?: boolean;
  className?: string;
}

export function Pagination({ page, pageSize, total, onPageChange, disabled = false, className }: PaginationProps) {
  const t = useTranslations("common.pagination");
  if (total <= 0) {
    return null;
  }
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);

  return (
    <nav
      aria-label={t("label")}
      className={cn("flex flex-wrap items-center justify-between gap-(--space-3) text-muted-foreground", className)}
    >
      <p aria-live="polite">{t("summary", { from, to, total })}</p>
      <div className="flex items-center gap-(--space-2)">
        <Button
          variant="outline"
          onClick={() => onPageChange(current - 1)}
          disabled={disabled || current <= 1}
          className="px-(--space-3)"
        >
          <ChevronLeft aria-hidden />
          {t("previous")}
        </Button>
        <span className="px-(--space-1) whitespace-nowrap">{t("page", { page: current, pages })}</span>
        <Button
          variant="outline"
          onClick={() => onPageChange(current + 1)}
          disabled={disabled || current >= pages}
          className="px-(--space-3)"
        >
          {t("next")}
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
