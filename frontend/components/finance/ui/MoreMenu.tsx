"use client";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useLang } from "@/lib/finance/i18n";
import { Button } from "./Button";

type Item = { label: string; icon: LucideIcon; onClick: () => void; show?: boolean };

/** Holds the actions that are needed only now and then, so that each page keeps one clear main button. */
export function MoreMenu({ items }: { items: Item[] }) {
  const { t } = useLang();
  const shown = items.filter((i) => i.show !== false);
  if (!shown.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button look="outline">{t("ui.more")}<ChevronDown size={18} aria-hidden /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-32px)]">
        {shown.map(({ label, icon: Icon, onClick }) => <DropdownMenuItem key={label} onSelect={onClick} className="min-h-(--button-height) gap-(--space-3) px-(--space-3) font-medium"><Icon aria-hidden className="size-5 text-(--brand-primary)" />{label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
