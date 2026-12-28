"use client";

// The School profile card: the school's names, address, phone and email in
// both languages, shown on printed documents. It sends only its own six
// fields; the school code is shown read-only (ZeeQwat sets it).

import { zodResolver } from "@hookform/resolvers/zod";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { type FieldError, useForm } from "react-hook-form";
import type { z } from "zod";

import { FormInput } from "@/components/FormInput";
import { Button } from "@/components/ui/button";
import { isSettingsMessageKey, PROFILE_FIELDS, profileSchema, settingsFormErrors } from "@/lib/school-settings-form";
import { useSaveSchoolSettings } from "@/services/school-settings";
import type { SchoolSettings } from "@/types/school-settings";

type ProfileInput = z.input<typeof profileSchema>;
type ProfileValues = z.output<typeof profileSchema>;

function toFormValues(settings: SchoolSettings): ProfileInput {
  return {
    name: settings.name,
    name_my: settings.name_my,
    address_en: settings.address_en,
    address_my: settings.address_my,
    phone: settings.phone,
    email: settings.email,
  };
}

export function ProfileCard({ settings }: { settings: SchoolSettings }) {
  const t = useTranslations("admin.schoolSettings");
  const save = useSaveSchoolSettings();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const form = useForm<ProfileInput, unknown, ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: toFormValues(settings),
  });
  const {
    register,
    formState: { errors },
  } = form;

  /** An API message: a known one in the UI language, others as the server sent them. */
  function serverText(value: string): string {
    return isSettingsMessageKey(value) ? t(`errors.${value}`) : value;
  }

  /** A field's error: a Zod key (lib/school-settings-form.ts) in the UI language, or an API message. */
  function fieldError(error: FieldError | undefined): string | undefined {
    if (!error?.message) return undefined;
    return error.type === "server" ? serverText(error.message) : t(`errors.${error.message}`);
  }

  async function onSubmit(values: ProfileValues) {
    setFormError(null);
    setSaved(false);
    try {
      const updated = await save.mutateAsync({
        name: values.name,
        name_my: values.name_my,
        address_en: values.address_en,
        address_my: values.address_my,
        phone: values.phone,
        email: values.email,
      });
      form.reset(toFormValues(updated));
      setSaved(true);
    } catch (error) {
      const { fields, form: formMessage } = settingsFormErrors(error, PROFILE_FIELDS);
      let first = true;
      for (const name of PROFILE_FIELDS) {
        const fieldMessage = fields[name];
        if (fieldMessage !== undefined) {
          form.setError(name, { type: "server", message: fieldMessage }, { shouldFocus: first });
          first = false;
        }
      }
      if (formMessage !== undefined) {
        setFormError(serverText(formMessage));
      } else if (first) {
        setFormError(t("errors.saveFailed"));
      }
    }
  }

  return (
    <section
      aria-labelledby="school-profile-heading"
      className="flex min-w-0 flex-col gap-(--space-4) rounded-(--card-radius) border bg-card p-(--card-padding)"
    >
      <div>
        <h2 id="school-profile-heading" className="text-(length:--font-size-section) font-semibold">
          {t("profile.title")}
        </h2>
        <p className="mt-(--space-1) text-muted-foreground">{t("profile.hint")}</p>
      </div>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        onChange={() => setSaved(false)}
        className="flex flex-col gap-(--space-4)"
      >
        <div className="grid gap-(--space-4) sm:grid-cols-2">
          <FormInput
            label={t("profile.name")}
            autoComplete="organization"
            error={fieldError(errors.name)}
            {...register("name")}
          />
          <FormInput
            label={t("profile.nameMy")}
            optional
            autoComplete="off"
            lang="my"
            error={fieldError(errors.name_my)}
            {...register("name_my")}
          />
          <FormInput
            label={t("profile.addressEn")}
            optional
            autoComplete="street-address"
            error={fieldError(errors.address_en)}
            {...register("address_en")}
          />
          <FormInput
            label={t("profile.addressMy")}
            optional
            autoComplete="off"
            lang="my"
            error={fieldError(errors.address_my)}
            {...register("address_my")}
          />
          <FormInput
            label={t("profile.phone")}
            optional
            type="tel"
            autoComplete="tel"
            error={fieldError(errors.phone)}
            {...register("phone")}
          />
          <FormInput
            label={t("profile.email")}
            optional
            type="email"
            autoComplete="email"
            error={fieldError(errors.email)}
            {...register("email")}
          />
          <FormInput label={t("profile.code")} hint={t("profile.codeHint")} value={settings.code} readOnly />
        </div>
        {formError && (
          <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
            {formError}
          </p>
        )}
        <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-center sm:justify-end">
          <p role="status" className="flex items-center gap-(--space-1) text-(--success) empty:hidden">
            {saved && (
              <>
                <Check aria-hidden className="size-4" />
                {t("profile.saved")}
              </>
            )}
          </p>
          <Button type="submit" disabled={save.isPending} className="px-(--space-4)">
            {save.isPending ? t("saving") : t("profile.save")}
          </Button>
        </div>
      </form>
    </section>
  );
}
