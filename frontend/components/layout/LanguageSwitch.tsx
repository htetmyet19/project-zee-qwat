"use client";
import { useLang, type Lang } from "@/lib/i18n";

const NAMES: [Lang, string][] = [["my", "မြန်မာ"], ["en", "English"]];

/** `compact`: on a phone only the other language is shown, to leave room for the title. */
export function LanguageSwitch({ compact }: { compact?: boolean }) {
  const { lang, setLang, t } = useLang();
  return (
    <div role="group" aria-label={t("Language", "ဘာသာစကား")} className="flex shrink-0 rounded-xl border border-line bg-surface p-0.5">
      {NAMES.map(([code, name]) => (
        <button
          key={code} type="button" lang={code} aria-pressed={lang === code} onClick={() => setLang(code)}
          className={`min-h-10 rounded-lg px-3 font-semibold ${lang === code ? "bg-brand text-on-brand" : "text-ink hover:bg-hover"} ${compact && lang === code ? "max-sm:hidden" : ""}`}
        >{name}</button>
      ))}
    </div>
  );
}
