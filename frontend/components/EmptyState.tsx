// Shared "nothing to show" block: no results, not found, no access, or a load
// error. Pass translated text; add an action (e.g. a Retry button) if the user
// can do something about it.

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  /** A button or link shown under the text. */
  action?: ReactNode;
  /** `alert` announces the block to screen readers (use it for errors). */
  role?: "alert" | "status";
  className?: string;
}

export function EmptyState({ title, description, icon: Icon, action, role, className }: EmptyStateProps) {
  return (
    <div
      role={role}
      className={cn(
        "flex flex-col items-center gap-(--space-2) px-(--space-4) py-(--space-8) text-center",
        className,
      )}
    >
      {Icon && (
        <span className="mb-(--space-1) flex size-10 items-center justify-center rounded-full bg-(--neutral-bg) text-(--neutral)">
          <Icon aria-hidden className="size-5" />
        </span>
      )}
      <p className="font-medium text-foreground">{title}</p>
      {description && <p className="max-w-md text-muted-foreground">{description}</p>}
      {action && <div className="mt-(--space-2)">{action}</div>}
    </div>
  );
}
