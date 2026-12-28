"use client";

// Edit a guardian's details: name, Burmese name, phone and email. The phone is
// saved in its normal form (09…), whatever spacing or +95 was typed. Also
// exports the four fields, which the add-guardian dialog shows for a new
// guardian. Its opener remounts it (React `key`) each time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { type FieldErrors, type Path, useForm, type UseFormRegister } from "react-hook-form";

import { FormAlert, placeServerErrors } from "@/components/academics/form-errors";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { localName } from "@/lib/academic-helpers";
import { type GuardianFormInput, type GuardianFormValues, guardianSchema } from "@/lib/guardian-form";
import { useSaveGuardian } from "@/services/guardians";
import type { GuardianDetail } from "@/types/guardians";

import { useGuardianText } from "./guardian-text";

export const GUARDIAN_FIELDS = ["full_name", "name_my", "phone", "email"] as const;

/**
 * A guardian's four fields, for any form whose values include them. `text`
 * turns an error (a Zod key or an API message) into the UI language.
 */
export function GuardianFields<F extends GuardianFormInput>({
  register,
  errors,
  text,
}: {
  register: UseFormRegister<F>;
  errors: FieldErrors<F>;
  text: (message: string) => string;
}) {
  const t = useTranslations("admin.guardians.fields");
  const own = errors as FieldErrors<GuardianFormInput>;
  function props(name: (typeof GUARDIAN_FIELDS)[number]) {
    const message = own[name]?.message;
    return { error: message ? text(message) : undefined, ...register(name as Path<F>) };
  }
  return (
    <>
      <div className="grid gap-(--space-4) sm:grid-cols-2">
        <FormInput label={t("full_name")} autoComplete="off" {...props("full_name")} />
        <FormInput label={t("name_my")} optional autoComplete="off" lang="my" {...props("name_my")} />
      </div>
      <div className="grid gap-(--space-4) sm:grid-cols-2">
        <FormInput label={t("phone")} type="tel" inputMode="tel" autoComplete="off" hint={t("phoneHint")} {...props("phone")} />
        <FormInput label={t("email")} optional type="email" autoComplete="off" {...props("email")} />
      </div>
    </>
  );
}

export interface GuardianFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  guardian: GuardianDetail;
}

export function GuardianFormModal({ open, onOpenChange, guardian }: GuardianFormModalProps) {
  const t = useTranslations("admin.guardians");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const text = useGuardianText();
  const save = useSaveGuardian();
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();

  const form = useForm<GuardianFormInput, unknown, GuardianFormValues>({
    resolver: zodResolver(guardianSchema),
    defaultValues: {
      full_name: guardian.full_name,
      name_my: guardian.name_my,
      phone: guardian.phone,
      email: guardian.email,
    },
  });

  async function onSubmit(values: GuardianFormValues) {
    setFormError(null);
    try {
      await save.mutateAsync({ id: guardian.id, data: values });
      onOpenChange(false);
    } catch (error) {
      setFormError(placeServerErrors(error, GUARDIAN_FIELDS, form.setError, text, tAcademics("saveFailed")));
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && save.isPending) return;
    onOpenChange(next);
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={t("form.editTitle", { name: localName(guardian.full_name, guardian.name_my, locale) })}
      hideCloseButton={save.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={save.isPending} className="px-(--space-4)">
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={save.isPending} className="px-(--space-4)">
            {save.isPending ? tAcademics("actions.saving") : tAcademics("actions.save")}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
        {formError && <FormAlert>{formError}</FormAlert>}
        <GuardianFields register={form.register} errors={form.formState.errors} text={text} />
      </form>
    </Modal>
  );
}
