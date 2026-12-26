"use client";
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useLang } from "@/lib/i18n";

type Props = { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean };

/** A native dialog: the browser handles the focus trap and the Escape key. */
export function Modal({ title, onClose, children, footer, wide }: Props) {
  const { t } = useLang();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-24px)] rounded-card bg-surface p-0 text-ink shadow-float ${wide ? "max-w-4xl" : "max-w-2xl"}`}
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-line px-6 py-3">
          <h2 className="flex-1 text-xl font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close", "ပိတ်ရန်")} className="grid size-12 place-items-center rounded-btn hover:bg-hover"><X size={20} /></button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-line px-6 py-3">{footer}</footer>}
      </div>
    </dialog>
  );
}
