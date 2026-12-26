"use client";

// "Create user" modal: the form, then a "User created" view with the one-time
// activation link. The page remounts it (React `key`) each time it opens, so
// it always starts with an empty form.

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Controller, type FieldPath, useForm } from "react-hook-form";

import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { LANGUAGES } from "@/lib/locale";
import { SCHOOL_ROLES } from "@/lib/roles";
import {
  apiErrorToFieldErrors,
  ruleMessageKey,
  type UserFormInput,
  type UserFormValues,
  userFormSchema,
} from "@/lib/user-form";
import { useCreateUser } from "@/services/admin-users";
import type { CreatedSchoolUser } from "@/types/api";

import { ActivationLinkPanel } from "./ActivationLinkPanel";

const FORM_FIELDS = ["email", "full_name", "phone", "role", "preferred_language"] as const;
type FormField = (typeof FORM_FIELDS)[number];

function isFormField(name: string): name is FormField {
  return (FORM_FIELDS as readonly string[]).includes(name);
}

export function CreateUserModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("admin.users");
  const tCommon = useTranslations("common");
  const tRoles = useTranslations("roles");
  const tLanguages = useTranslations("language");
  const createUser = useCreateUser();
  const [created, setCreated] = useState<CreatedSchoolUser | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();
  const roleLabelId = useId();
  const languageLabelId = useId();

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<UserFormInput, unknown, UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: { email: "", full_name: "", phone: "", role: undefined, preferred_language: "en" },
  });

  // Zod messages are keys under form.errors; server messages are shown as sent
  // unless they're a known business rule.
  function fieldError(name: FieldPath<UserFormInput>): string | undefined {
    const message = errors[name]?.message;
    if (!message) return undefined;
    if (t.has(`form.errors.${message}`)) return t(`form.errors.${message}`);
    const rule = ruleMessageKey(message);
    return rule ? t(`rules.${rule}`) : message;
  }

  async function onSubmit(values: UserFormValues) {
    setFormError(null);
    try {
      const user = await createUser.mutateAsync({ ...values, phone: values.phone ?? "" });
      setCreated(user);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setFormError(t("createModal.failed"));
        return;
      }
      const { form, fields } = apiErrorToFieldErrors(error);
      const unplaced: string[] = [];
      for (const [name, message] of Object.entries(fields)) {
        if (isFormField(name)) {
          setError(name, { type: "server", message }, { shouldFocus: true });
        } else {
          unplaced.push(message);
        }
      }
      if (form && ruleMessageKey(form) === "duplicateEmail") {
        // Belongs next to the field the admin has to change.
        setError("email", { type: "server", message: form }, { shouldFocus: true });
      } else if (form) {
        const rule = ruleMessageKey(form);
        unplaced.unshift(rule ? t(`rules.${rule}`) : form);
      }
      if (unplaced.length > 0) {
        setFormError(unplaced.join(" "));
      } else if (!form && Object.keys(fields).length === 0) {
        setFormError(t("createModal.failed"));
      }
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
      <form id={formId} noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
        {formError && (
          <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
            {formError}
          </p>
        )}
        <FormInput
          label={t("form.fullName")}
          autoComplete="off"
          error={fieldError("full_name")}
          {...register("full_name")}
        />
        <FormInput
          label={t("form.email")}
          type="email"
          autoComplete="off"
          error={fieldError("email")}
          {...register("email")}
        />
        <FormInput
          label={t("form.phone")}
          type="tel"
          autoComplete="off"
          optional
          error={fieldError("phone")}
          {...register("phone")}
        />
        <div className="grid gap-(--space-4) sm:grid-cols-2">
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <div className="flex flex-col gap-(--space-2)">
                <Label id={roleLabelId}>{t("form.role")}</Label>
                <Select value={field.value ?? ""} onValueChange={field.onChange} name={field.name}>
                  <SelectTrigger
                    ref={field.ref}
                    onBlur={field.onBlur}
                    aria-labelledby={roleLabelId}
                    aria-invalid={errors.role ? true : undefined}
                    aria-describedby={errors.role ? `${roleLabelId}-error` : undefined}
                    className="w-full rounded-(--button-radius) data-[size=default]:h-(--button-height)"
                  >
                    <SelectValue placeholder={t("form.rolePlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {SCHOOL_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {tRoles(role)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.role && (
                  <p id={`${roleLabelId}-error`} className="text-(length:--font-size-caption) text-destructive">
                    {fieldError("role")}
                  </p>
                )}
              </div>
            )}
          />
          <Controller
            control={control}
            name="preferred_language"
            render={({ field }) => (
              <div className="flex flex-col gap-(--space-2)">
                <Label id={languageLabelId}>{t("form.language")}</Label>
                <Select value={field.value} onValueChange={field.onChange} name={field.name}>
                  <SelectTrigger
                    ref={field.ref}
                    onBlur={field.onBlur}
                    aria-labelledby={languageLabelId}
                    aria-invalid={errors.preferred_language ? true : undefined}
                    aria-describedby={errors.preferred_language ? `${languageLabelId}-error` : undefined}
                    className="w-full rounded-(--button-radius) data-[size=default]:h-(--button-height)"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGUAGES.map(({ locale, label }) => (
                      <SelectItem key={locale} value={locale}>
                        {tLanguages(label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.preferred_language && (
                  <p id={`${languageLabelId}-error`} className="text-(length:--font-size-caption) text-destructive">
                    {fieldError("preferred_language")}
                  </p>
                )}
              </div>
            )}
          />
        </div>
      </form>
    </Modal>
  );
}
