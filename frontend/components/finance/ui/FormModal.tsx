"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { FinanceError } from "@/lib/finance/api";
import { useLang, type Both, type Text } from "@/lib/finance/i18n";
import { Button } from "./Button";
import { ErrorNote } from "./Feedback";
import { FormInput, type Kind, type Option } from "./FormInput";
import { Modal } from "./Modal";

export type Values = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Field = {
  name: string; label: Text; type?: Kind; options?: Option[]; required?: boolean; hint?: ReactNode; full?: boolean;
  /** Rarely needed or already filled in: shown only after opening "More details". */
  more?: boolean;
  max?: string; min?: string; empty?: string; show?: (values: Values) => boolean;
};
type Props = {
  title: string; fields: Field[] | ((values: Values) => Field[]); initial?: Values; submit?: Text; wide?: boolean;
  save: (values: Values) => Promise<unknown>; onClose: () => void; children?: ReactNode | ((values: Values, set: (patch: Values) => void) => ReactNode);
};

const filled = z.any().refine((value) => value !== undefined && value !== null && value !== "", { error: "ui.fillInThisField" });
/** Only what is on screen has to be filled in. The server checks the amounts, dates and rights. */
export const schemaFor = (shown: Field[]) => z.looseObject(Object.fromEntries(shown.map((f) => [f.name, f.required ? filled : z.any().optional()])));

/** One form for the whole module: it shows server errors beside the field and closes only after saving. */
export function FormModal({ title, fields, initial = {}, submit = "ui.save", save, onClose, children, wide }: Props) {
  const { t, tx } = useLang();
  const [refused, setRefused] = useState<Record<string, Text | Both>>({});
  const [error, setError] = useState<unknown>(null);
  const [openMore, setOpenMore] = useState(false);
  const visible = (values: Values) => (typeof fields === "function" ? fields(values) : fields).filter((f) => !f.show || f.show(values));
  const { control, handleSubmit, setValue, clearErrors, formState: { errors, isSubmitting } } = useForm<Values>({
    defaultValues: initial,
    resolver: (values, context, options) => zodResolver(schemaFor(visible(values)))(values, context, options),
  });
  const values = useWatch({ control }) as Values;
  const shown = visible(values);
  const extra = shown.filter((f) => f.more);
  const set = (patch: Values) => {
    for (const [name, value] of Object.entries(patch)) setValue(name, value);
    clearErrors(Object.keys(patch));
    setRefused((all) => Object.fromEntries(Object.entries(all).filter(([name]) => !(name in patch))));
  };
  const openFor = (names: object) => { if (extra.some((f) => f.name in names)) setOpenMore(true); };
  const go = handleSubmit(async (ready) => {
    setError(null);
    try {
      await save(ready);
      onClose();
    } catch (e) {
      const names = e instanceof FinanceError ? e.fields : {};
      openFor(names);
      setRefused(names);
      setError(e);
    }
  }, openFor);
  const problem = (name: string) => refused[name] ?? (errors[name]?.message as string | undefined);
  const inputs = (list: Field[]) => list.map((f) => (
    <div key={f.name} className={f.full || ["student", "textarea", "file", "choice"].includes(f.type ?? "") ? "sm:col-span-2" : ""}>
      <FormInput {...f} label={tx(f.label)} value={values[f.name]} onChange={(v) => set({ [f.name]: v })} error={problem(f.name)} />
    </div>
  ));
  return (
    <Modal
      title={title} onClose={onClose} wide={wide}
      footer={<><Button look="outline" onClick={onClose}>{t("common.cancel")}</Button><Button busy={isSubmitting} onClick={() => go()}>{tx(submit)}</Button></>}
    >
      <form noValidate className="space-y-6" onSubmit={go}>
        <div className="grid gap-6 sm:grid-cols-2">{inputs(shown.filter((f) => !f.more))}</div>
        {extra.length > 0 && (
          <details open={openMore} onToggle={(e) => setOpenMore(e.currentTarget.open)} className="rounded-(--button-radius) border px-(--space-4)">
            <summary className="flex min-h-(--button-height) cursor-pointer items-center gap-(--space-2) font-semibold text-(--brand-primary)"><ChevronDown size={18} aria-hidden className={openMore ? "rotate-180" : ""} />{t("ui.moreDetails")}</summary>
            <div className="grid gap-6 pt-2 pb-4 sm:grid-cols-2">{inputs(extra)}</div>
          </details>
        )}
        <button type="submit" hidden />
      </form>
      {typeof children === "function" ? children(values, set) : children}
      <ErrorNote error={error} />
    </Modal>
  );
}
