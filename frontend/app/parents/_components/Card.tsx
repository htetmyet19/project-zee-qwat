import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const CARD = "rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm";

export function Card({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn(CARD, className)}>
      <h2 className="mb-(--space-3) text-(length:--font-size-section) font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** One headline figure with a line of context below it. */
export function StatCard({
  title,
  value,
  icon: Icon,
  children,
}: {
  title: string;
  value: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section className={cn(CARD, "flex flex-col gap-(--space-2)")}>
      <h2 className="flex items-center gap-(--space-2) text-muted-foreground">
        <Icon aria-hidden className="size-4 shrink-0" />
        {title}
      </h2>
      <p className="text-(length:--font-size-page) font-semibold tabular-nums">{value}</p>
      <div className="text-muted-foreground">{children}</div>
    </section>
  );
}
