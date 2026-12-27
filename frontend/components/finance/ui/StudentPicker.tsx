"use client";
import { Search, X } from "lucide-react";
import { useState } from "react";
import { TextInput } from "./TextInput";
import { useApi, type Page } from "@/lib/finance/api";
import { latin, useLang, type Ref } from "@/lib/finance/i18n";

export type Student = { id: number; code: string; name_en: string; name_my: string; grade: Ref; section: string; guardian: Ref; guardian_phone: string };
export const studentRef = (s: Student): Ref => ({ id: s.id, code: s.code, en: s.name_en, my: s.name_my });

export function StudentPicker({ id, value, onChange, invalid, hint, floating }: { id: string; value: Ref | null; onChange: (value: Ref | null) => void; invalid?: boolean; hint?: string; /** Shows the answers over the page instead of moving it down. */ floating?: boolean }) {
  const { t, pick, both } = useLang();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(true);
  const found = useApi<Page<Student>>(text.trim() ? "students" : null, { q: latin(text.trim()), page_size: 6 });
  if (value)
    return (
      <div className="field flex items-center gap-2 bg-(--brand-accent)">
        <span className="flex-1 font-semibold">{pick(value)} <span className="font-normal text-(--text-secondary)">{value.code}</span></span>
        <button type="button" id={id} aria-label={t("ui.chooseAnotherStudent")} onClick={() => { onChange(null); setText(""); }} className="grid size-(--button-height) place-items-center rounded-(--button-radius) hover:bg-(--hover-bg)"><X size={18} /></button>
      </div>
    );
  return (
    <div className="relative" onFocus={() => setOpen(true)} onBlur={(e) => { if (floating && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }} onKeyDown={(e) => { if (floating && e.key === "Escape") setOpen(false); }}>
      <div className="relative">
        <Search size={18} aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-(--text-secondary)" />
        <TextInput id={id} aria-invalid={invalid} autoComplete="off" className="ps-10" value={text} onChange={(e) => { setText(e.target.value); setOpen(true); }} placeholder={hint ?? t("ui.nameIdOrPhone")} />
      </div>
      {open && text.trim() && found.data && (
        <ul onMouseDown={(e) => e.preventDefault()} className={`mt-1 divide-y divide-(--border) rounded-(--button-radius) border border-(--border) bg-(--surface) ${floating ? "absolute inset-x-0 top-full z-10 shadow-md" : ""}`}>
          {found.data.results.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => { setText(""); onChange(studentRef(s)); }} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start hover:bg-(--hover-bg)">
                <span className="flex-1"><b>{both(s.name_en, s.name_my)}</b><small className="block text-(--text-secondary)">{pick(s.grade)} · {t("common.parent")} {pick(s.guardian)}</small></span>
                <span className="text-(--text-secondary)">{s.code}</span>
              </button>
            </li>
          ))}
          {!found.data.results.length && <li className="px-3 py-2 text-(--text-secondary)">{t("ui.noStudentFound")}</li>}
        </ul>
      )}
    </div>
  );
}
