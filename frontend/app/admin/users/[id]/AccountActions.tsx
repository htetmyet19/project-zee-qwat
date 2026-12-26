"use client";

// The account action buttons on a user's page (Deactivate or Activate, and
// Reset password), each behind a confirm modal. A new activation link from
// Activate or Reset password is shown once in the same modal, exactly like
// after creating a user.

import { KeyRound, UserCheck, UserX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import { type UserAction, useUserAction } from "@/services/admin-users";
import type { ActivationLink, SchoolUser } from "@/types/api";

import { ActivationLinkPanel } from "../ActivationLinkPanel";
import { FormAlert, useRuleMessage } from "../UserFormFields";

const COPY = {
  activate: { title: "activateTitle", description: "activateDescription", confirm: "activate", busy: "activating" },
  deactivate: {
    title: "deactivateTitle",
    description: "deactivateDescription",
    confirm: "deactivate",
    busy: "deactivating",
  },
  "reset-password": { title: "resetTitle", description: "resetDescription", confirm: "resetPassword", busy: "resetting" },
} as const satisfies Record<UserAction, Record<string, string>>;

export interface AccountActionsProps {
  user: SchoolUser;
  /**
   * The admin's own account: Deactivate and Reset password are hidden (the
   * backend refuses both). A reset would sign the admin out mid-action and
   * lose the one-time link.
   */
  isSelf: boolean;
}

export function AccountActions({ user, isSelf }: AccountActionsProps) {
  const t = useTranslations("admin.users.detail.actions");
  const tCommon = useTranslations("common");
  const ruleMessage = useRuleMessage();
  const activate = useUserAction(user.id, "activate");
  const deactivate = useUserAction(user.id, "deactivate");
  const resetPassword = useUserAction(user.id, "reset-password");
  const mutations = { activate, deactivate, "reset-password": resetPassword };

  const [action, setAction] = useState<UserAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<ActivationLink | null>(null);
  // Deactivate and Activate replace each other: after one succeeds, its
  // button is gone, so the modal sends focus to the one now shown.
  const toggleRef = useRef<HTMLButtonElement>(null);

  const current = action ? mutations[action] : null;
  const busy = current?.isPending ?? false;

  function open(next: UserAction) {
    setError(null);
    setLink(null);
    setAction(next);
  }

  // Closing while the request is in flight would lose a one-time link.
  function handleOpenChange(next: boolean) {
    if (!next && !busy) {
      setAction(null);
    }
  }

  async function confirm() {
    if (!action) return;
    setError(null);
    try {
      if (action === "deactivate") {
        await deactivate.mutateAsync();
        setAction(null);
      } else if (action === "activate") {
        const result = await activate.mutateAsync();
        if (result.activation_link) {
          setLink(result.activation_link);
        } else {
          setAction(null);
        }
      } else {
        const result = await resetPassword.mutateAsync();
        setLink(result.activation_link);
      }
    } catch (err) {
      const form = err instanceof ApiError ? apiErrorToFieldErrors(err).form : undefined;
      setError(form ? ruleMessage(form) : t("failed"));
    }
  }

  const inactive = user.status === "inactive";

  return (
    <div className="flex flex-wrap gap-(--space-2)">
      {!inactive && !isSelf && (
        <Button variant="outline" onClick={() => open("reset-password")} className="px-(--space-4)">
          <KeyRound aria-hidden />
          {t("resetPassword")}
        </Button>
      )}
      {inactive ? (
        <Button ref={toggleRef} onClick={() => open("activate")} className="px-(--space-4)">
          <UserCheck aria-hidden />
          {t("activate")}
        </Button>
      ) : (
        !isSelf && (
          <Button ref={toggleRef} variant="destructive" onClick={() => open("deactivate")} className="px-(--space-4)">
            <UserX aria-hidden />
            {t("deactivate")}
          </Button>
        )
      )}

      {action && link ? (
        <Modal
          open
          onOpenChange={handleOpenChange}
          returnFocusTo={action === "reset-password" ? undefined : toggleRef}
          title={action === "activate" ? t("activatedTitle") : t("resetDoneTitle")}
          description={
            action === "activate"
              ? t("activatedDescription", { name: user.full_name })
              : t("resetDoneDescription", { name: user.full_name })
          }
          footer={<Button onClick={() => setAction(null)}>{t("done")}</Button>}
        >
          <ActivationLinkPanel link={link} />
        </Modal>
      ) : (
        action && (
          <Modal
            open
            onOpenChange={handleOpenChange}
            returnFocusTo={action === "reset-password" ? undefined : toggleRef}
            title={t(COPY[action].title, { name: user.full_name })}
            description={t(COPY[action].description)}
            size="sm"
            hideCloseButton={busy}
            footer={
              <>
                <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={busy}>
                  {tCommon("cancel")}
                </Button>
                <Button
                  variant={action === "deactivate" ? "destructive" : "default"}
                  onClick={confirm}
                  disabled={busy}
                  className="px-(--space-4)"
                >
                  {busy ? t(COPY[action].busy) : t(COPY[action].confirm)}
                </Button>
              </>
            }
          >
            {error && <FormAlert>{error}</FormAlert>}
          </Modal>
        )
      )}
    </div>
  );
}
