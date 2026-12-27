"use client";
import { Check, TriangleAlert, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useLang, type Both, type Text } from "@/lib/finance/i18n";

const Context = createContext<(text: Text | Both, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { say, t } = useLang();
  const [item, setItem] = useState<{ text: Text | Both; bad: boolean; key: number } | null>(null);
  const show = useCallback((text: Text | Both, bad = false) => setItem({ text, bad, key: Date.now() }), []);
  useEffect(() => {
    // Problems stay until they are closed, so nobody misses the reason.
    if (!item || item.bad) return;
    const timer = setTimeout(() => setItem(null), 4000);
    return () => clearTimeout(timer);
  }, [item]);
  return (
    <Context value={show}>
      {children}
      <div aria-live="assertive" className="no-print fixed inset-x-4 bottom-4 z-50 flex justify-center pointer-events-none">
        {item && (
          <div key={item.key} className={`pointer-events-auto flex max-w-xl items-start gap-3 rounded-(--card-radius) px-4 py-3 font-medium shadow-md ${item.bad ? "bg-(--error) text-(--on-primary)" : "bg-(--brand-dark) text-(--on-primary)"}`}>
            {item.bad ? <TriangleAlert size={20} className="mt-1 shrink-0" aria-hidden /> : <Check size={20} className="mt-1 shrink-0" aria-hidden />}
            <span>{say(item.text)}</span>
            <button type="button" onClick={() => setItem(null)} aria-label={t("common.close")} className="-m-1 p-1"><X size={18} /></button>
          </div>
        )}
      </div>
    </Context>
  );
}
