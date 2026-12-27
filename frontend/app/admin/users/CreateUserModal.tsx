"use client";

// "Create user" modal: the form, then a "User created" view with the one-time
// activation link. The page remounts it (React `key`) each time it opens, so
// it always starts with an empty form.

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { type UserFormInput, type UserFormValues, userFormSchema } from "@/lib/user-form";
import { useCreateUser } from "@/services/admin-users";
import type { CreatedSchoolUser } from "@/types/api";

import { ActivationLinkPanel } from "./ActivationLinkPanel";
import { FormAlert, placeServerErrors, UserFormFields, useRuleMessage } from "./UserFormFields";

export function CreateUserModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("admin.users");
  const tCommon = useTranslations("common");
  const ruleMessage = useRuleMessage();
  const createUser = useCreateUser();
  const [created, setCreated] = useState<CreatedSchoolUser | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();

  const form = useForm<UserFormInput, unknown, UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: { email: "", full_name: "", phone: "", role: undefined, preferred_language: "en" },
  });

  async function onSubmit(values: UserFormValues) {
    setFormError(null);
    try {
      const user = await createUser.mutateAsync({ ...values, phone: values.phone ?? "" });
      setCreated(user);
    } catch (error) {
      setFormError(placeServerErrors(error, form.setError, ruleMessage, t("createModal.failed")));
    }
  }

  // Closing while the request is in flight would lose the one-time link.
  function handleOpenChange(next: boolean) {
    if (!next && createUser.isPending) return;
    onOpenChange(next);
  }

  if (created) {
    return (
      <Modal
        open={open}
        onOpenChange={handleOpenChange}
        title={t("createModal.createdTitle")}
        description={t("createModal.createdDescription", { name: created.full_name, email: created.email })}
        footer={<Button onClick={() => onOpenChange(false)}>{t("createModal.done")}</Button>}
      >
        <ActivationLinkPanel link={created.activation_link} />
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={t("createModal.title")}
      description={t("createModal.description")}
      hideCloseButton={createUser.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={createUser.isPending}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={createUser.isPending}>
            {createUser.isPending ? t("createModal.submitting") : t("createModal.submit")}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
        {formError && <FormAlert>{formError}</FormAlert>}
        <UserFormFields form={form} />
      </form>
    </Modal>
  );
}
