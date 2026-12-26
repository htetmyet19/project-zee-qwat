"use client";

// Set up an account from its one-time activation link (/activate?uid=..&token=..).
// Signed-out page: brand and language switch, no app shell. The link works
// once and for 72 hours; the server decides, this page only reports it.

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Brand } from "@/components/brand/Brand";
import { FormInput } from "@/components/FormInput";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Loading } from "@/components/Loading";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { activateAccount } from "@/services/auth";

// Error messages are keys under `activate.errors` in messages/*.json.
const schema = z
  .object({
    password: z.string().min(8, "passwordTooShort"),
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, { message: "passwordMismatch", path: ["confirm"] });

type Values = z.infer<typeof schema>;

// Django password-validator codes translated under `activate.errors.<code>`.
const PASSWORD_CODES = [
  "password_too_short",
  "password_too_common",
  "password_entirely_numeric",
  "password_too_similar",
] as const;
type PasswordCode = (typeof PASSWORD_CODES)[number];

function isPasswordCode(code: unknown): code is PasswordCode {
  return (PASSWORD_CODES as readonly unknown[]).includes(code);
}

/** One password-rule failure: a known code to translate, else the server's English text. */
type PasswordProblem = { code: PasswordCode } | { message: string };

/**
 * The password-validator failures from a 400 body
 * (`{"password": [msg, ...], "password_codes": [code, ...]}`, two parallel
 * lists), or `null` if the body has none. Any other 400 (`{"detail": ..}`, or
 * a DRF field error for a malformed uid or token) means the link can't be used.
 */
function passwordProblems(data: unknown): PasswordProblem[] | null {
  if (typeof data !== "object" || data === null || !Object.hasOwn(data, "password")) {
    return null;
  }
  const { password, password_codes: codes } = data as { password: unknown; password_codes?: unknown };
  const messages = Array.isArray(password) ? password : [password];
  const problems: PasswordProblem[] = [];
  messages.forEach((message, index) => {
    const code: unknown = Array.isArray(codes) ? codes[index] : undefined;
    if (isPasswordCode(code)) {
      problems.push({ code });
    } else if (typeof message === "string") {
      problems.push({ message });
    }
  });
  return problems.length > 0 ? problems : null;
}

export default function ActivatePage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <ActivatePageContent />
    </Suspense>
  );
}

function ActivatePageContent() {
  const t = useTranslations("activate");
  const params = useSearchParams();
  const uid = params.get("uid") ?? "";
  const token = params.get("token") ?? "";
  const [result, setResult] = useState<"done" | "invalid" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // A link without its uid or token can't work: say so without asking the server.
  const view = !uid || !token ? "invalid" : (result ?? "form");

  // When the form is replaced by the outcome, move focus to it so keyboard
  // and screen-reader users aren't left on a button that no longer exists.
  const outcomeRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (result) outcomeRef.current?.focus();
  }, [result]);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirm: "" },
  });

  async function onSubmit({ password }: Values) {
    setFormError(null);
    try {
      await activateAccount(uid, token, password);
      setResult("done");
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        const problems = passwordProblems(error.data);
        if (problems) {
          // Known codes in the UI language; an unknown one in the server's English.
          const message = problems.map((problem) => ("code" in problem ? t(`errors.${problem.code}`) : problem.message));
          setError("password", { type: "server", message: message.join(" ") }, { shouldFocus: true });
        } else {
          setResult("invalid");
        }
        return;
      }
      setFormError(t("errors.generic"));
    }
  }

  /** A client-side message is a key under activate.errors; a server one is already translated. */
  function fieldError(error: { type: string; message?: string } | undefined): string | undefined {
    if (!error?.message) return undefined;
    return error.type === "server" ? error.message : t(`errors.${error.message}`);
  }

  const signIn = (
    <Button asChild className="mt-(--space-6) w-full">
      <Link href="/login">{t("signIn")}</Link>
    </Button>
  );

  let content: ReactNode;
  if (view === "done") {
    content = (
      <>
        <span className="flex size-10 items-center justify-center rounded-full bg-(--success-bg) text-(--success)">
          <CircleCheck aria-hidden className="size-5" />
        </span>
        <h1 ref={outcomeRef} tabIndex={-1} className="mt-(--space-4) text-(length:--font-size-page) font-semibold outline-none">
          {t("done.title")}
        </h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("done.description")}</p>
        {signIn}
      </>
    );
  } else if (view === "invalid") {
    content = (
      <>
        <h1 ref={outcomeRef} tabIndex={-1} className="text-(length:--font-size-page) font-semibold outline-none">
          {t("title")}
        </h1>
        <p role="alert" className="mt-(--space-4) rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
          {t("invalid")}
        </p>
        {signIn}
      </>
    );
  } else {
    content = (
      <>
        <h1 className="text-(length:--font-size-page) font-semibold">{t("title")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>

        <form className="mt-(--space-6) flex flex-col gap-(--space-4)" onSubmit={handleSubmit(onSubmit)} noValidate>
          {formError && (
            <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
              {formError}
            </p>
          )}
          <FormInput
            id="password"
            type="password"
            autoComplete="new-password"
            autoFocus
            label={t("password")}
            hint={t("passwordHint")}
            error={fieldError(errors.password)}
            {...register("password")}
          />
          <FormInput
            id="confirm"
            type="password"
            autoComplete="new-password"
            label={t("confirm")}
            error={fieldError(errors.confirm)}
            {...register("confirm")}
          />
          <Button type="submit" className="mt-(--space-2) w-full" disabled={isSubmitting}>
            {isSubmitting ? t("submitting") : t("submit")}
          </Button>
        </form>
      </>
    );
  }

  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-(--space-6) p-(--space-6)">
      <LanguageSwitch className="absolute top-(--space-4) right-(--space-4)" />
      <Brand markHeight={48} textClassName="text-(length:--font-size-page)" />
      <div className="w-full max-w-sm rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">{content}</div>
    </main>
  );
}
