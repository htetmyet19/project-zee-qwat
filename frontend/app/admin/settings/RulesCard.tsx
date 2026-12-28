"use client";

// The School rules card: how attendance is taken and which days are school
// days. It sends only these two fields. "Per period" stays disabled until the
// timetable exists; a school that already holds it (set in Django admin) keeps
// it checked, and Controller still submits it.

import { zodResolver } from "@hookform/resolvers/zod";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Controller, type ControllerRenderProps, type FieldPath, useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { isSettingsMessageKey, RULES_FIELDS, rulesSchema, settingsFormErrors } from "@/lib/school-settings-form";
import { useSaveSchoolSettings } from "@/services/school-settings";
import type { SchoolSettings } from "@/types/school-settings";

type RulesValues = z.infer<typeof rulesSchema>;

interface Option<V extends string> {
  value: V;
  label: string;
  disabled?: boolean;
  /** The id of a note about this option (read with it by screen readers). */
  describedBy?: string;
  note?: string;
}

/** A stacked radio group bound to one form field through `Controller`. */
function RadioGroup<N extends FieldPath<RulesValues>>({
  field,
  legend,
  options,
  hint,
  error,
}: {
  field: ControllerRenderProps<RulesValues, N>;
  legend: string;
  options: Option<RulesValues[N]>[];
  hint?: string;
  error?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <fieldset aria-describedby={describedBy} className="flex min-w-0 flex-col gap-(--space-2)">
      <legend className="mb-(--space-2) font-medium">{legend}</legend>
      {options.map((option) => (
        <div key={option.value} className="flex flex-col gap-(--space-1)">
          <label className="flex min-h-(--button-height) cursor-pointer items-center gap-(--space-3) rounded-(--button-radius) border px-(--space-3) py-(--space-2) has-checked:border-primary has-checked:bg-(--active-bg) has-disabled:cursor-not-allowed has-disabled:text-muted-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <input
              type="radio"
              name={field.name}
              value={option.value}
              checked={field.value === option.value}
              disabled={option.disabled}
              aria-describedby={option.describedBy}
              onChange={() => field.onChange(option.value)}
              onBlur={field.onBlur}
              ref={field.value === option.value ? field.ref : undefined}
              className="size-4 shrink-0 accent-(--brand-primary) outline-none"
            />
            <span className="min-w-0 wrap-break-word">{option.label}</span>
          </label>
          {option.note && (
            <p id={option.describedBy} className="ps-(--space-3) text-(length:--font-size-caption) text-muted-foreground">
              {option.note}
            </p>
          )}
        </div>
      ))}
      {hint && (
        <p id={hintId} className="text-(length:--font-size-caption) text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-(length:--font-size-caption) text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function RulesCard({ settings }: { settings: SchoolSettings }) {
  const t = useTranslations("admin.schoolSettings");
  const save = useSaveSchoolSettings();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const lockedId = useId();
  const locked = !settings.period_attendance_ready;

  const form = useForm<RulesValues>({
    resolver: zodResolver(rulesSchema),
    defaultValues: { attendance_mode: settings.attendance_mode, school_week: settings.school_week },
  });
  const { errors } = form.formState;

  /** An API message: a known one in the UI language, others as the server sent them. */
  function serverText(value: string | undefined): string | undefined {
    if (value === undefined) return undefined;
    return isSettingsMessageKey(value) ? t(`errors.${value}`) : value;
  }

  async function onSubmit(values: RulesValues) {
    setFormError(null);
    setSaved(false);
    try {
      const updated = await save.mutateAsync({
        attendance_mode: values.attendance_mode,
        school_week: values.school_week,
      });
      form.reset({ attendance_mode: updated.attendance_mode, school_week: updated.school_week });
      setSaved(true);
    } catch (error) {
      const { fields, form: formMessage } = settingsFormErrors(error, RULES_FIELDS);
      let first = true;
      for (const name of RULES_FIELDS) {
        const fieldMessage = fields[name];
        if (fieldMessage !== undefined) {
          form.setError(name, { type: "server", message: fieldMessage }, { shouldFocus: first });
          first = false;
        }
      }
      if (formMessage !== undefined) {
        setFormError(serverText(formMessage) ?? null);
      } else if (first) {
        setFormError(t("errors.saveFailed"));
      }
    }
  }

  return (
    <section
      aria-labelledby="school-rules-heading"
      className="flex min-w-0 flex-col gap-(--space-4) rounded-(--card-radius) border bg-card p-(--card-padding)"
    >
      <h2 id="school-rules-heading" className="text-(length:--font-size-section) font-semibold">
        {t("rules.title")}
      </h2>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        onChange={() => setSaved(false)}
        className="flex flex-col gap-(--space-6)"
      >
        <Controller
          control={form.control}
          name="attendance_mode"
          render={({ field }) => (
            <RadioGroup
              field={field}
              legend={t("rules.attendanceMode")}
              error={serverText(errors.attendance_mode?.message)}
              options={[
                { value: "day", label: t("rules.day") },
                {
                  value: "period",
                  label: t("rules.period"),
                  disabled: locked,
                  describedBy: locked ? lockedId : undefined,
                  note: locked ? t("rules.periodLocked") : undefined,
                },
              ]}
            />
          )}
        />
        <Controller
          control={form.control}
          name="school_week"
          render={({ field }) => (
            <RadioGroup
              field={field}
              legend={t("rules.schoolWeek")}
              hint={t("rules.weekHint")}
              error={serverText(errors.school_week?.message)}
              options={[
                { value: "mon_fri", label: t("rules.monFri") },
                { value: "mon_sat", label: t("rules.monSat") },
              ]}
            />
          )}
        />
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
                {t("rules.saved")}
              </>
            )}
          </p>
          <Button type="submit" disabled={save.isPending} className="px-(--space-4)">
            {save.isPending ? t("saving") : t("rules.save")}
          </Button>
        </div>
      </form>
    </section>
  );
}
