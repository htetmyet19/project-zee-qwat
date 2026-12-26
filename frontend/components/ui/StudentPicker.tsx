"use client";
import { Search, X } from "lucide-react";
import { useState } from "react";
import { useApi, type Page } from "@/lib/api";
import { latin, useLang, type Ref } from "@/lib/i18n";

export type Student = { id: number; code: string; name_en: string; name_my: string; grade: Ref; section: string; guardian: Ref; guardian_phone: string };
export const studentRef = (s: Student): Ref => ({ id: s.id, code: s.code, en: s.name_en, my: s.name_my });

export function StudentPicker({ id, value, onChange, invalid }: { id: string; value: Ref | null; onChange: (value: Ref | null) => void; invalid?: boolean }) {
  const { t, pick } = useLang();
  const [text, setText] = useState("");
  const found = useApi<Page<Student>>(text.trim() ? "students" : null, { q: latin(text.trim()), page_size: 6 });
  if (value)
    return (
      <div className="field flex items-center gap-2 bg-soft">
        <span className="flex-1 font-semibold">{pick(value)} <span className="font-normal text-muted">{value.code}</span></span>
        <button type="button" id={id} aria-label={t("Choose another student", "အခြားကျောင်းသား ရွေးရန်")} onClick={() => { onChange(null); setText(""); }} className="grid size-9 place-items-center rounded-btn hover:bg-hover"><X size={18} /></button>
      </div>
    );
  return (
    <div>
      <div className="relative">
        <Search size={18} aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
        <input id={id} aria-invalid={invalid} autoComplete="off" className="field ps-10" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Name, ID or phone", "အမည်၊ အမှတ် သို့မဟုတ် ဖုန်း")} />
      </div>
      {text.trim() && found.data && (
        <ul className="mt-1 divide-y divide-line rounded-btn border border-line bg-surface">
          {found.data.results.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onChange(studentRef(s))} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start hover:bg-hover">
                <span className="flex-1"><b>{t(s.name_en, s.name_my)}</b><small className="block text-muted">{pick(s.grade)} · {t("Parent", "မိဘ")} {pick(s.guardian)}</small></span>
                <span className="text-muted">{s.code}</span>
              </button>
            </li>
          ))}
          {!found.data.results.length && <li className="px-3 py-2 text-muted">{t("No student found", "ကျောင်းသား ရှာမတွေ့ပါ")}</li>}
        </ul>
      )}
    </div>
  );
}
