"use client";
import type { LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";
import { latin, useLang, type Both, type Ref, type Text } from "@/lib/finance/i18n";
import { TextInput } from "./TextInput";
import { StudentPicker } from "./StudentPicker";

export type Kind = "text" | "money" | "number" | "date" | "month" | "select" | "textarea" | "file" | "student" | "check" | "choice";
export type Option = { value: string | number; label: string; note?: string; icon?: LucideIcon };
export const refs = (rows: Ref[], pick: (r: Ref) => string): Option[] => rows.map((r) => ({ value: r.id, label: r.code ? `${r.code} ${pick(r)}` : pick(r) }));

/** Money and numbers accept Burmese or ordinary digits and show thousand separators while typing. */
export function NumberInput({ value, onChange, money, ...rest }: { value: string; onChange: (v: string) => void; money?: boolean; id?: string; invalid?: boolean; label?: string }) {
  const { digits } = useLang();
  const [whole, part] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (part === undefined ? "" : `.${part}`);
  return (
    <TextInput
      id={rest.id} aria-label={rest.label} aria-invalid={rest.invalid} inputMode="decimal" autoComplete="off"
      className="num text-end" value={digits(grouped)}
      onChange={(e) => {
        const next = latin(e.target.value).replace(/,/g, "");
        if ((money ? /^\d{0,12}$/ : /^\d{0,6}(\.\d{0,2})?$/).test(next)) onChange(next);
      }}
    />
  );
}

type Props = {
  label: string; type?: Kind; value: unknown; onChange: (value: never) => void; error?: Text | Both; hint?: ReactNode;
  options?: Option[]; required?: boolean; max?: string; min?: string; empty?: string;
};

export function FormInput({ label, type = "text", value, onChange, error, hint, options, required, max, min, empty }: Props) {
  const { t, say } = useLang();
  const id = useId();
  const set = onChange as (value: unknown) => void;
  const text = (value ?? "") as string;
  const common = { id, "aria-invalid": !!error, "aria-describedby": error || hint ? `${id}-note` : undefined, className: "field" };
  if (type === "check")
    return (
      <label className="flex min-h-(--button-height) items-center gap-3">
        <input type="checkbox" className="size-5 accent-(--brand-primary)" checked={!!value} onChange={(e) => set(e.target.checked)} />
        <span>{label}{hint && <small className="block text-(--text-secondary)">{hint}</small>}</span>
      </label>
    );
  if (type === "choice")
    return (
      <fieldset aria-describedby={error || hint ? `${id}-note` : undefined}>
        <legend className="mb-2 font-semibold">{label}</legend>
        <div className={`grid gap-2 ${options?.some((o) => o.note) ? "" : "sm:grid-cols-3"}`}>
          {options?.map(({ value: v, label: name, note, icon: Icon }) => (
            <label key={v} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-(--button-radius) border-2 px-4 py-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-(color:--brand-primary) ${String(v) === String(text) ? "border-(--brand-primary) bg-(--brand-accent)" : "border-(--input-border) hover:bg-(--hover-bg)"}`}>
              <input type="radio" name={id} className="size-5 shrink-0 accent-(--brand-primary)" checked={String(v) === String(text)} onChange={() => set(String(v))} />
              {Icon && <Icon size={22} aria-hidden className="shrink-0 text-(--brand-primary)" />}
              <span className="font-semibold">{name}{note && <small className="block font-normal text-(--text-secondary)">{note}</small>}</span>
            </label>
          ))}
        </div>
        {error && <p id={`${id}-note`} className="mt-1 font-medium text-(--error)">{say(error)}</p>}
      </fieldset>
    );
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label} {!required && type !== "student" && <span className="font-normal text-(--text-secondary)">({t("ui.optional")})</span>}
      </label>
      {type === "select" ? (
        <select {...common} value={text} onChange={(e) => set(e.target.value)}>
          <option value="">{empty ?? t("ui.choose")}</option>
          {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : type === "textarea" ? (
        <textarea {...common} rows={2} maxLength={250} value={text} onChange={(e) => set(e.target.value)} />
      ) : type === "file" ? (
        <input {...common} type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => set(e.target.files?.[0])} />
      ) : type === "money" || type === "number" ? (
        <NumberInput id={id} money={type === "money"} invalid={!!error} value={String(text)} onChange={set} />
      ) : type === "student" ? (
        <StudentPicker id={id} value={(value as Ref) ?? null} onChange={set} invalid={!!error} />
      ) : (
        <TextInput {...common} className="" type={type} max={max} min={min} value={text} onChange={(e) => set(e.target.value)} />
      )}
      {error ? <p id={`${id}-note`} className="mt-1 font-medium text-(--error)">{say(error)}</p> : hint ? <p id={`${id}-note`} className="mt-1 text-(length:--font-size-caption) text-(--text-secondary)">{hint}</p> : null}
    </div>
  );
}
