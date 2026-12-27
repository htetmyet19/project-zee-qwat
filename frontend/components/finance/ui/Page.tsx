"use client";
import type { ReactNode } from "react";
import { Tabs as TabRow, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLang } from "@/lib/finance/i18n";

/** Title, a short explanation, and the main button of the page. */
export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-(--space-6) flex flex-wrap items-center gap-(--space-4)">
      <div className="min-w-60 flex-1"><h1 className="text-(length:--font-size-page) leading-snug font-semibold">{title}</h1>{sub && <p className="text-(--text-secondary)">{sub}</p>}</div>
      {children && <div className="no-print flex flex-wrap gap-(--space-2)">{children}</div>}
    </div>
  );
}

export function Card({ title, action, children, pad }: { title?: ReactNode; action?: ReactNode; children: ReactNode; pad?: boolean }) {
  return (
    <section className="overflow-hidden rounded-(--card-radius) bg-(--surface) border">
      {(title || action) && (
        <header className="flex flex-wrap items-center gap-3 px-6 py-4">
          {title && <h2 className="flex-1 text-(length:--font-size-section) font-bold">{title}</h2>}
          {action}
        </header>
      )}
      <div className={pad ? "p-6" : ""}>{children}</div>
    </section>
  );
}

/** The page itself shows what belongs to the chosen tab, so the server is asked only for that. */
export function Tabs<K extends string>({ value, onChange, items }: { value: K; onChange: (key: K) => void; items: { key: K; label: string; count?: number }[] }) {
  const { n } = useLang();
  return (
    <TabRow value={value} onValueChange={(key) => onChange(key as K)} activationMode="manual" className="no-print mb-6">
      <TabsList className="flex h-auto! max-w-full flex-wrap justify-start gap-(--space-1) rounded-(--card-radius) border bg-(--surface) p-(--space-1)">
        {items.map((i) => (
          <TabsTrigger key={i.key} value={i.key} className="min-h-(--button-height) flex-none px-(--space-4) font-semibold whitespace-normal text-(--text-primary) data-active:bg-(--brand-primary) data-active:text-(--on-primary)">
            {i.label}{!!i.count && <span className="min-w-6 rounded-full bg-(--highlight) px-2 text-center text-(length:--font-size-caption) font-bold text-(--on-highlight)">{n(i.count)}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </TabRow>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-(--border)">
      {items.map(([label, value]) => <div key={label} className="flex items-center justify-between gap-4 py-2"><dt className="text-(--text-secondary)">{label}</dt><dd className="text-end font-semibold">{value}</dd></div>)}
    </dl>
  );
}

/** Shows how far a longer job has come, for example a month of salaries. */
export function Steps({ items, now }: { items: string[]; now: number }) {
  const { n } = useLang();
  return (
    <ol className="mb-6 grid gap-2 sm:auto-cols-fr sm:grid-flow-col">
      {items.map((text, i) => (
        <li key={text} aria-current={i === now ? "step" : undefined} className={`flex items-center gap-3 rounded-(--button-radius) px-4 py-2 font-semibold ${i === now ? "bg-(--brand-primary) text-(--on-primary)" : i < now ? "bg-(--success-bg) text-(--success)" : "border border-(--border) bg-(--surface) text-(--text-secondary)"}`}>
          <span className={`grid size-7 shrink-0 place-items-center rounded-full ${i === now ? "bg-(--highlight) text-(--on-highlight)" : i < now ? "bg-(--success) text-(--on-primary)" : "bg-(--brand-accent) text-(--text-primary)"}`}>{i < now ? "✓" : n(i + 1)}</span>{text}
        </li>
      ))}
    </ol>
  );
}
