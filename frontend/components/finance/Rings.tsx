import { Wallet } from "lucide-react";

export type Ring = { label: string; note: string; percent: number; text: string; color: string };

/** One or two circles that fill up. The numbers stand below, so the colours are never needed to read it. */
export function Rings({ items }: { items: Ring[] }) {
  return (
    <div className="px-6 pb-6 text-center">
      <div className="relative mx-auto size-48">
        <svg viewBox="0 0 200 200" aria-hidden className="size-full -rotate-90">
          {items.map((r, i) => {
            const radius = 88 - i * 25, round = 2 * Math.PI * radius;
            return <g key={r.label} fill="none" strokeWidth="11" strokeLinecap="round"><circle cx="100" cy="100" r={radius} stroke="var(--neutral-bg)" />{r.percent > 0 && <circle cx="100" cy="100" r={radius} stroke={r.color} strokeDasharray={`${(Math.min(r.percent, 100) / 100) * round} ${round}`} />}</g>;
          })}
        </svg>
        <span className="absolute inset-0 grid place-items-center text-(--text-secondary)"><Wallet size={32} aria-hidden /></span>
      </div>
      <dl className="mt-4 flex justify-center gap-4 *:flex-1">
        {items.map((r) => <div key={r.label}><dt className="flex items-center justify-center gap-2"><span className="size-3 rounded-full" style={{ background: r.color }} />{r.label}</dt><dd className="text-(length:--font-size-page) font-bold">{r.text}</dd><dd className="text-(length:--font-size-caption) text-(--text-secondary)">{r.note}</dd></div>)}
      </dl>
    </div>
  );
}
