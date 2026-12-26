"use client";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useLang } from "@/lib/i18n";
import { Button } from "./Button";
import { useAway } from "./useAway";

type Item = { label: string; icon: LucideIcon; onClick: () => void; show?: boolean };

/** Holds the actions that are needed only now and then, so that each page keeps one clear main button. */
export function MoreMenu({ items }: { items: Item[] }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const box = useAway<HTMLDivElement>(open, () => setOpen(false));
  const shown = items.filter((i) => i.show !== false);
  if (!shown.length) return null;
  return (
    <div ref={box} className="relative">
      <Button look="outline" aria-expanded={open} onClick={() => setOpen(!open)}>{t("More", "အခြား")} <ChevronDown size={18} aria-hidden /></Button>
      {open && (
        <ul className="absolute start-0 top-full z-10 mt-1 w-72 max-w-[calc(100vw-32px)] overflow-hidden rounded-card border border-line bg-surface py-1 shadow-float sm:start-auto sm:end-0">
          {shown.map(({ label, icon: Icon, onClick }) => (
            <li key={label}><button type="button" onClick={() => { setOpen(false); onClick(); }} className="flex min-h-(--button-height) w-full items-center gap-3 px-4 py-2 text-start font-semibold hover:bg-hover"><Icon size={20} aria-hidden className="shrink-0 text-brand" />{label}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
