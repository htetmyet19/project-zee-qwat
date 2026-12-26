"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { use, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Brand } from "@/components/brand/Brand";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, ensureCsrf, getCookie } from "@/lib/api";
import { LOCALE_COOKIE, setLocaleCookie } from "@/lib/locale";
import { safeNext } from "@/lib/roles";
import { login, ME_QUERY_KEY } from "@/services/auth";

// Which login.errors message to show. Mapped by status rather than showing
// the backend's English `detail`, so the error follows the UI language.
function errorKey(error: unknown): "invalid" | "locked" | "generic" {
  if (error instanceof ApiError) {
    if (error.status === 400) {
      return "invalid";
    }
    if (error.status === 429) {
      return "locked";
    }
  }
  return "generic";
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = use(searchParams);
  const nextPath = typeof next === "string" ? next : null;

  const t = useTranslations("login");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const schema = useMemo(
    () =>
      z.object({
        email: z
          .string()
          .trim()
          .min(1, t("errors.emailRequired"))
          .pipe(z.email(t("errors.emailInvalid"))),
        password: z.string().min(1, t("errors.passwordRequired")),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  // Django needs the csrftoken cookie before it accepts the login POST.
  useEffect(() => {
    ensureCsrf().catch(() => {
      // Retried on submit below.
    });
  }, []);

  async function onSubmit({ email, password }: z.output<typeof schema>) {
    setFormError(null);
    try {
      if (!getCookie("csrftoken")) {
        await ensureCsrf();
      }
      const me = await login(email, password);
      queryClient.setQueryData(ME_QUERY_KEY, me);
      const target = safeNext(nextPath, me.role);
      // First sign-in on this browser: use the language from the user's profile.
      // A choice made with the switch on this page (the cookie) wins.
      let languageChanged = false;
      if (!getCookie(LOCALE_COOKIE)) {
        setLocaleCookie(me.preferred_language);
        languageChanged = me.preferred_language !== locale;
      }
      if (me.role === "super_admin" || languageChanged) {
        // Django admin is on another origin, outside the Next router. A new
        // language needs a full load too: client navigation keeps the root
        // layout, so <html lang> and the messages would stay in the old one.
        window.location.assign(target);
      } else {
        router.replace(target);
      }
    } catch (error) {
      setFormError(t(`errors.${errorKey(error)}`));
    }
  }

  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-(--space-6) p-(--space-6)">
      <LanguageSwitch className="absolute top-(--space-4) right-(--space-4)" />
      <Brand markHeight={48} textClassName="text-(length:--font-size-page)" />
      <div className="w-full max-w-sm rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
        <h1 className="text-(length:--font-size-page) font-semibold">{t("title")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>

        <form className="mt-(--space-6) flex flex-col gap-(--space-4)" onSubmit={handleSubmit(onSubmit)} noValidate>
          {formError && (
            <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
              {formError}
            </p>
          )}

          <div className="flex flex-col gap-(--space-2)">
            <Label htmlFor="email">{t("email")}</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              className="h-(--button-height)"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? "email-error" : undefined}
              {...register("email")}
            />
            {errors.email && (
              <p id="email-error" className="text-(length:--font-size-caption) text-destructive">
                {errors.email.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-(--space-2)">
            <Label htmlFor="password">{t("password")}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              className="h-(--button-height)"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? "password-error" : undefined}
              {...register("password")}
            />
            {errors.password && (
              <p id="password-error" className="text-(length:--font-size-caption) text-destructive">
                {errors.password.message}
              </p>
            )}
          </div>

          <Button type="submit" className="mt-(--space-2) w-full" disabled={isSubmitting}>
            {isSubmitting ? t("submitting") : t("submit")}
          </Button>
        </form>
      </div>
    </main>
  );
}
