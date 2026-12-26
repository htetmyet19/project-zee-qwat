"use client";

// Shared modal dialog on top of shadcn's Dialog (Radix: focus trap, Escape to
// close, focus returns to the trigger). If the action removes the trigger
// (e.g. Deactivate becomes Activate), pass `returnFocusTo` so focus lands on
// the replacement instead of the page body. Adds a translated close button, a
// title and optional description wired to aria-labelledby/-describedby, and a
// body that scrolls on short phone screens instead of running off the page.
//
// Teams: always use this Modal, never shadcn's raw `Dialog`. `DialogContent`'s
// built-in close button has an English-only screen-reader label ("Close"), so
// Burmese users would hear English; this Modal turns it off and adds a
// translated one.

import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode, RefObject } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
} as const;

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Buttons at the bottom; on phones they stack, primary action on top. */
  footer?: ReactNode;
  size?: keyof typeof SIZES;
  /** Hide the corner close button (e.g. while a request is in flight). */
  hideCloseButton?: boolean;
  /**
   * Where focus goes when the modal closes, instead of the element that opened
   * it. Used if it's still on the page; otherwise focus returns as usual.
   */
  returnFocusTo?: RefObject<HTMLElement | null>;
  className?: string;
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
  hideCloseButton = false,
  returnFocusTo,
  className,
}: ModalProps) {
  const t = useTranslations("common");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          const target = returnFocusTo?.current;
          if (target?.isConnected) {
            event.preventDefault();
            target.focus();
          }
        }}
        // Without a description Radix warns unless aria-describedby is explicitly unset.
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] flex-col gap-(--space-4) overflow-y-auto rounded-(--card-radius) p-(--card-padding) text-(length:--font-size-body)",
          SIZES[size],
          className,
        )}
      >
        <div className="flex items-start justify-between gap-(--space-3)">
          <div className="flex min-w-0 flex-col gap-(--space-1) wrap-break-word">
            <DialogTitle className="text-(length:--font-size-section) leading-snug font-semibold">{title}</DialogTitle>
            {description && (
              <DialogDescription className="text-(length:--font-size-body)">{description}</DialogDescription>
            )}
          </div>
          {!hideCloseButton && (
            <DialogClose asChild>
              <Button variant="ghost" size="icon" className="-mt-(--space-1) -mr-(--space-2) size-(--button-height) shrink-0" aria-label={t("close")}>
                <XIcon aria-hidden />
              </Button>
            </DialogClose>
          )}
        </div>
        {children}
        {footer && (
          <div className="flex flex-col-reverse gap-(--space-2) sm:flex-row sm:justify-end">{footer}</div>
        )}
      </DialogContent>
    </Dialog>
  );
}
