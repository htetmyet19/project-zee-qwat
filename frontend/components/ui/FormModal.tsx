"use client";
import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { useLang, type Both, type Text } from "@/lib/i18n";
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

/** One form for the whole module: it shows server errors beside the field and closes only after saving. */
export function FormModal({ title, fields, initial = {}, submit = ["Save", "သိမ်းရန်"], save, onClose, children, wide }: Props) {
  const { t, tx } = useLang();
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Record<string, Both>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [openMore, setOpenMore] = useState(false);
  const set = (patch: Values) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))));
  };
  const shown = (typeof fields === "function" ? fields(values) : fields).filter((f) => !f.show || f.show(values));
  async function go() {
    const missing = shown.filter((f) => f.required && (values[f.name] === undefined || values[f.name] === null || values[f.name] === ""));
    if (missing.length) {
      if (missing.some((f) => f.more)) setOpenMore(true);
      setErrors(Object.fromEntries(missing.map((f) => [f.name, { en: "Fill in this field", my: "ဒီအကွက်ကို ဖြည့်ပါ" }])));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await save(values);
      onClose();
    } catch (e) {
      const fieldErrors = e instanceof ApiError ? e.fields : {};
      if (shown.some((f) => f.more && fieldErrors[f.name])) setOpenMore(true);
      setErrors(fieldErrors);
      setError(e);
      setBusy(false);
    }
  }
  const inputs = (list: Field[]) => list.map((f) => (
    <div key={f.name} className={f.full || ["student", "textarea", "file", "choice"].includes(f.type ?? "") ? "sm:col-span-2" : ""}>
      <FormInput {...f} label={tx(f.label)} value={values[f.name]} onChange={(v) => set({ [f.name]: v })} error={errors[f.name]} />
    </div>
  ));
  const extra = shown.filter((f) => f.more);
  return (
    <Modal
      title={title} onClose={onClose} wide={wide}
      footer={<><Button look="outline" onClick={onClose}>{t("Cancel", "မလုပ်တော့ပါ")}</Button><Button busy={busy} onClick={go}>{tx(submit)}</Button></>}
    >
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="grid gap-5 sm:grid-cols-2">{inputs(shown.filter((f) => !f.more))}</div>
        {extra.length > 0 && (
          <details open={openMore} onToggle={(e) => setOpenMore(e.currentTarget.open)} className="rounded-btn border border-line px-4">
            <summary className="flex min-h-(--button-height) cursor-pointer items-center gap-2 font-semibold text-brand"><ChevronDown size={18} aria-hidden className={openMore ? "rotate-180" : ""} />{t("More details", "အသေးစိတ် ထပ်ဖြည့်ရန်")}</summary>
            <div className="grid gap-5 pt-2 pb-4 sm:grid-cols-2">{inputs(extra)}</div>
          </details>
        )}
        <button type="submit" hidden />
      </form>
      {typeof children === "function" ? children(values, set) : children}
      <ErrorNote error={error} />
    </Modal>
  );
}
