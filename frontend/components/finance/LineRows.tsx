"use client";
import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/finance/ui";
import { useLang } from "@/lib/finance/i18n";

/** Rows that can be added and removed inside a form (fees, installments, budget lines, journal lines). */
export function LineRows<T>({ title, rows, onChange, blank, children, foot }: {
  title: string; rows: T[]; onChange: (rows: T[]) => void; blank: T; foot?: ReactNode; children: (row: T, set: (patch: Partial<T>) => void, index: number) => ReactNode;
}) {
  const { t } = useLang();
  return (
    <fieldset className="rounded-(--card-radius) border border-(--border) p-4">
      <legend className="px-2 font-bold">{title}</legend>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-1 items-center gap-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">{children(row, (patch) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r))), index)}</div>
            <button type="button" disabled={rows.length < 2} onClick={() => onChange(rows.filter((_, i) => i !== index))} aria-label={t("lineRows.removeThisRow")} className="grid size-(--button-height) shrink-0 place-items-center rounded-(--button-radius) text-(--error) hover:bg-(--error-bg) disabled:opacity-30"><Trash2 size={18} /></button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button small look="secondary" icon={Plus} onClick={() => onChange([...rows, blank])}>{t("lineRows.addARow")}</Button>
        <div className="flex-1 text-end font-semibold">{foot}</div>
      </div>
    </fieldset>
  );
}

export function PlainSelect({ label, value, onChange, options }: { label: string; value: string | number; onChange: (v: string) => void; options: { value: string | number; label: string }[] }) {
  return (
    <select aria-label={label} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
