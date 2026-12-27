import { cn } from "cn";
import { Loader2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Button as Base } from "@/components/ui/button";

type Look = { look?: "primary" | "secondary" | "outline"; icon?: LucideIcon; small?: boolean };
const VARIANT = { primary: "default", secondary: "secondary", outline: "outline" } as const;
/** Long Burmese labels may take two lines, so the height is only a minimum. */
const shape = (look: Look["look"] = "primary", small?: boolean) =>
  cn("h-auto rounded-(--button-radius) py-1 text-center font-semibold whitespace-normal", small ? "min-h-(--button-height) px-(--space-3)" : "min-h-(--button-height) px-(--space-4)", look === "outline" && "border-(--input-border) bg-(--surface)");

/** The shared button, with an icon and a sign that it is working. */
export function Button({ look = "primary", icon: Icon, busy, small, className, children, disabled, ...rest }: ComponentProps<"button"> & Look & { busy?: boolean }) {
  const Shown = busy ? Loader2 : Icon;
  return (
    <Base type="button" variant={VARIANT[look]} disabled={disabled || busy} className={cn(shape(look, small), className)} {...rest}>
      {Shown && <Shown size={18} aria-hidden className={busy ? "animate-spin" : ""} />}
      {children}
    </Base>
  );
}

/** A link that looks like a button: it opens another page. */
export function LinkButton({ look = "primary", icon: Icon, small, className, children, ...rest }: ComponentProps<typeof Link> & Look) {
  return <Base asChild variant={VARIANT[look]} className={cn(shape(look, small), className)}><Link prefetch={false} {...rest}>{Icon && <Icon size={18} aria-hidden />}{children}</Link></Base>;
}

/** The same for a file from the server, such as an Excel list. */
export function FileButton({ look = "secondary", icon: Icon, small, className, href, children }: Look & { href: string; className?: string; children: ReactNode }) {
  return <Base asChild variant={VARIANT[look]} className={cn(shape(look, small), className)}><a href={href}>{Icon && <Icon size={18} aria-hidden />}{children}</a></Base>;
}
