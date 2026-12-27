"use client";
import { cn } from "cn";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLang } from "@/lib/finance/i18n";

type Props = { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean };

/** The shared dialog with a title bar and a row of buttons. Pressing beside it does not close it, so nobody loses what they typed. */
export function Modal({ title, onClose, children, footer, wide }: Props) {
  const { t } = useLang();
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton={false} aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}
        className={cn("flex max-h-[92dvh] flex-col gap-0 rounded-(--card-radius) p-0 text-(length:--font-size-body)", wide ? "sm:max-w-4xl" : "sm:max-w-2xl")}
      >
        <header className="flex items-center gap-(--space-3) border-b px-(--space-6) py-(--space-3)">
          <DialogTitle className="flex-1 text-(length:--font-size-section) leading-snug font-semibold">{title}</DialogTitle>
          <DialogClose asChild><Button variant="ghost" size="icon" aria-label={t("common.close")} className="size-(--button-height)"><X className="size-5" /></Button></DialogClose>
        </header>
        <div className="flex-1 space-y-6 overflow-y-auto px-(--space-6) py-6">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-(--space-3) border-t px-(--space-6) py-(--space-3)">{footer}</footer>}
      </DialogContent>
    </Dialog>
  );
}
