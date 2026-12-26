"use client";

// A one-time activation link with a Copy button, its expiry and the
// "shown only once" warning. Used after creating a user, and on a user's page
// after Reset password or after reactivating a user who never set a password.

import { Check, Copy, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActivationLink } from "@/types/api";

export function ActivationLinkPanel({ link }: { link: ActivationLink }) {
  const t = useTranslations("admin.users.activationLink");
  const format = useFormatter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopy("copied");
    } catch {
      // No clipboard access (insecure origin, permission denied): select the
      // text so the user can copy it with the keyboard or context menu.
      setCopy("failed");
      inputRef.current?.select();
    }
  }

  return (
    <div className="flex flex-col gap-(--space-3)">
      <div className="flex flex-col gap-(--space-2)">
        <Label htmlFor={inputId}>{t("label")}</Label>
        <div className="flex flex-col gap-(--space-2) sm:flex-row">
          <Input
            ref={inputRef}
            id={inputId}
            readOnly
            value={link.url}
            onFocus={(event) => event.currentTarget.select()}
            className="h-(--button-height) min-w-0 flex-1 rounded-(--button-radius) font-mono text-(length:--font-size-caption)"
          />
          <Button type="button" onClick={copyLink} className="shrink-0 px-(--space-4)">
            {copy === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copy === "copied" ? t("copied") : t("copy")}
          </Button>
        </div>
        <p aria-live="polite" className="text-(length:--font-size-caption) text-destructive">
          {copy === "failed" ? t("copyFailed") : null}
        </p>
      </div>
      <div className="flex gap-(--space-2) rounded-(--button-radius) bg-(--warning-bg) px-(--space-3) py-(--space-2) text-(--warning)">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-medium">{t("warning")}</p>
          <p>{t("expires", { date: format.dateTime(new Date(link.expires_at), { dateStyle: "medium", timeStyle: "short" }) })}</p>
        </div>
      </div>
    </div>
  );
}
