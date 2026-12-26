import { Loader2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";

const LOOKS = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "bg-soft text-ink hover:brightness-95",
  outline: "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--input-border)] hover:bg-hover",
  danger: "bg-error text-on-brand hover:brightness-90",
};
type Look = { look?: keyof typeof LOOKS; icon?: LucideIcon; small?: boolean };

const shape = (look: keyof typeof LOOKS, small?: boolean) =>
  `inline-flex items-center justify-center gap-2 rounded-btn font-semibold transition duration-150 disabled:opacity-55 ${small ? "min-h-9 px-3" : "min-h-(--button-height) px-5"} ${LOOKS[look]}`;

export function Button({ look = "primary", icon: Icon, busy, small, className = "", children, disabled, ...rest }: ComponentProps<"button"> & Look & { busy?: boolean }) {
  const Shown = busy ? Loader2 : Icon;
  return (
    <button type="button" disabled={disabled || busy} className={`${shape(look, small)} ${className}`} {...rest}>
      {Shown && <Shown size={small ? 17 : 20} aria-hidden className={`shrink-0 ${busy ? "animate-spin" : ""}`} />}
      {children}
    </button>
  );
}

/** A link that looks like a button: it opens another page. */
export function LinkButton({ look = "primary", icon: Icon, small, className = "", children, ...rest }: ComponentProps<typeof Link> & Look) {
  return <Link className={`${shape(look, small)} ${className}`} {...rest}>{Icon && <Icon size={small ? 17 : 20} aria-hidden className="shrink-0" />}{children}</Link>;
}
