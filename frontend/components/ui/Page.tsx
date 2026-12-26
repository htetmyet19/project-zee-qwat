"use client";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLang } from "@/lib/i18n";

/** The title goes to the top bar. The explanation and the main button stay above the content. */
export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useEffect(() => setBar(document.getElementById("page-title")), []);
  return (
    <div className="mb-5 flex flex-wrap items-center gap-4">
      {bar && createPortal(<h1 className="text-lg leading-snug font-extrabold sm:text-2xl xl:text-2xl">{title}</h1>, bar)}
      {sub && <p className="min-w-60 flex-1 text-muted">{sub}</p>}
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, action, children, pad }: { title?: ReactNode; action?: ReactNode; children: ReactNode; pad?: boolean }) {
  return (
    <section className="overflow-hidden rounded-card bg-surface shadow-card">
      {(title || action) && (
        <header className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
          {title && <h2 className="flex-1 text-lg font-bold">{title}</h2>}
          {action}
        </header>
      )}
      <div className={pad ? "p-6" : ""}>{children}</div>
    </section>
  );
}

export function Tabs<K extends string>({ value, onChange, items }: { value: K; onChange: (key: K) => void; items: { key: K; label: string; count?: number }[] }) {
  const { n } = useLang();
  return (
    <div data-tabs className="mb-5 flex max-w-full flex-wrap gap-1 rounded-xl bg-surface p-1 shadow-card sm:w-fit">
      {items.map((i) => (
        <button
          key={i.key} type="button" aria-pressed={value === i.key} onClick={() => onChange(i.key)}
          className={`flex min-h-(--button-height) shrink-0 items-center gap-2 rounded-lg px-4 font-semibold transition duration-150 ${value === i.key ? "bg-brand text-on-brand" : "hover:bg-hover"}`}
        >{i.label}{!!i.count && <span className="min-w-6 rounded-full bg-highlight px-1.5 text-center text-caption font-bold text-on-highlight">{n(i.count)}</span>}</button>
      ))}
    </div>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {items.map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-2"><dt className="text-muted">{label}</dt><dd className="text-end font-semibold">{value}</dd></div>)}
    </dl>
  );
}

/** Shows how far a longer job has come, for example a month of salaries. */
export function Steps({ items, now }: { items: string[]; now: number }) {
  const { n } = useLang();
  return (
    <ol className="mb-5 grid gap-2 sm:auto-cols-fr sm:grid-flow-col">
      {items.map((text, i) => (
        <li key={text} aria-current={i === now ? "step" : undefined} className={`flex items-center gap-3 rounded-btn px-4 py-2 font-semibold ${i === now ? "bg-brand text-on-brand" : i < now ? "bg-success-bg text-success" : "border border-line bg-surface text-muted"}`}>
          <span className={`grid size-7 shrink-0 place-items-center rounded-full ${i === now ? "bg-highlight text-on-highlight" : i < now ? "bg-success text-on-brand" : "bg-soft text-ink"}`}>{i < now ? "✓" : n(i + 1)}</span>{text}
        </li>
      ))}
    </ol>
  );
}
