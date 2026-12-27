"use client";

// Confirm-and-delete dialog for academic records and students. A delete the
// API refuses keeps the dialog open with the reason in the UI language: what
// still uses the record (`used_by`), or the rule (e.g. the current year).

import { useLocale, useTranslations } from "next-intl";
import { type RefObject, useState } from "react";

import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { academicMessageKey, usedByEntries } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";

import { FormAlert } from "./form-errors";

/**
 * The text for a refused or failed delete: "Can't delete this. It is still
 * used by: sections (2), …" for a blocked delete (unknown models by their raw
 * key), a contract message translated, any other `detail` as sent, else a
 * generic failure.
 */
export function useDeleteErrorText(): (error: unknown) => string {
  const t = useTranslations("admin.academics");
  const locale = useLocale();
  return (error) => {
    const entries = usedByEntries(error);
    if (entries && entries.length > 0) {
      const items = entries.map(({ key, count }) =>
        t.has(`usedBy.${key}`) ? t(`usedBy.${key}`, { count }) : `${key} (${count})`,
      );
      return t("deleteBlocked", { list: items.join(locale === "my" ? "၊ " : ", ") });
    }
    if (error instanceof ApiError) {
      const { form, fields } = apiErrorToFieldErrors(error);
      const message = form ?? Object.values(fields)[0];
      if (message) {
        const key = academicMessageKey(message);
        return key ? t(`messages.${key}`) : message;
      }
    }
    return t("deleteModal.failed");
  };
}

export interface DeleteRecordModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Translated question, e.g. "Delete Grade 5?". */
  title: string;
  /** Sends the delete; a rejection keeps the dialog open and shows why. */
  onConfirm: () => Promise<void>;
  /** Where focus goes after a successful delete, which removes the button that opened the dialog. */
  returnFocusTo?: RefObject<HTMLElement | null>;
}

export function DeleteRecordModal({ open, onOpenChange, title, onConfirm, returnFocusTo }: DeleteRecordModalProps) {
  const t = useTranslations("admin.academics.deleteModal");
  const tCommon = useTranslations("common");
  const errorText = useDeleteErrorText();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);

  // Each opening starts clean, however the last one ended.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setError(null);
      setDeleted(false);
    }
  }

  function handleOpenChange(next: boolean) {
    if (pending) return;
    onOpenChange(next);
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      setPending(false);
      setDeleted(true);
      onOpenChange(false);
    } catch (err) {
      setPending(false);
      setError(errorText(err));
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      description={t("description")}
      size="sm"
      hideCloseButton={pending}
      // Cancelled, the button that opened it is still there and gets focus back.
      returnFocusTo={deleted ? returnFocusTo : undefined}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending} className="px-(--space-4)">
            {tCommon("cancel")}
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={pending} className="px-(--space-4)">
            {pending ? t("deleting") : t("confirm")}
          </Button>
        </>
      }
    >
      {error && <FormAlert>{error}</FormAlert>}
    </Modal>
  );
}
