"use client";

import { ShieldAlert, Upload } from "lucide-react";
import { unstable_rethrow, useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { type FormEvent, Fragment, useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { useText } from "../_lib/format";
import { submitPaymentAction } from "../_lib/payment-actions";
import { checkPayment, earliestDate } from "../_lib/payment-rules";
import { checkProof, PROOF_EXTENSIONS } from "../_lib/proof";
import type {
  MoneyAccount,
  PaymentDraft,
  PaymentError,
  PaymentErrors,
  PaymentField,
  PaymentValues,
  SubmitResult,
} from "../_lib/types";

import { Card } from "./Card";
import { FormField } from "./FormField";
import { TextLink } from "./TextLink";

type FormError = Extract<SubmitResult, { ok: false }>["form"];

/** Method, account, details, then a review step. Nothing is sent before Submit. */
export function PaymentForm({
  childId,
  invoiceId,
  invoiceTitle,
  requestKey,
  accounts,
  available,
  today,
  initial,
}: {
  childId: string;
  invoiceId: string;
  invoiceTitle: string;
  /** New for every visit. The server makes one payment for one key, however often it is sent. */
  requestKey: string;
  accounts: MoneyAccount[];
  available: number;
  today: string;
  initial: PaymentDraft;
}) {
  const { t, formatDate, formatMoney } = useText();
  const locale = useLocale();
  const router = useRouter();
  const [key] = useState(requestKey);
  const [draft, setDraft] = useState(initial);
  const [proof, setProof] = useState<File | null>(null);
  const [errors, setErrors] = useState<PaymentErrors>({});
  const [formError, setFormError] = useState<FormError>();
  /** The checked details; emptied by every change, so the review never shows old ones. */
  const [checked, setChecked] = useState<PaymentValues | null>(null);
  const [failedChecks, setFailedChecks] = useState(0);
  const [isSending, startSending] = useTransition();
  const sent = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // The review is its own step in the browser's history, so Back returns to the
  // form with everything still filled in.
  const isReview = useSearchParams().get("step") === "review" && checked !== null;
  const account = accounts.find((item) => item.id === draft.account);
  const accountName = (item: MoneyAccount) => (locale === "my" ? item.name_my : item.name_en);

  useEffect(() => {
    if (isReview) {
      reviewHeading.current?.focus();
    }
  }, [isReview]);

  useEffect(() => {
    if (failedChecks > 0) {
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    }
  }, [failedChecks]);

  const errorText = (error: PaymentError | undefined) =>
    error && t(`pay.errors.${error.code}`, error.max === undefined ? {} : { max: formatMoney(error.max) });

  function setError(name: PaymentField, error?: PaymentError) {
    setErrors((current) => ({ ...current, [name]: error }));
  }

  function change(name: keyof PaymentDraft, value: string) {
    setDraft((current) => ({ ...current, [name]: value }));
    setChecked(null);
    setError(name);
    setFormError(undefined);
  }

  async function chooseProof(file: File | undefined) {
    if (!file) {
      return; // The file window was closed without a choice.
    }
    setProof(file);
    setChecked(null);
    const code = await checkProof(file);
    setError("evidence", code ? { code } : undefined);
  }

  async function review(event: FormEvent) {
    event.preventDefault();
    const { errors: found, values } = checkPayment(draft, { accounts, available, today });
    const code = await checkProof(proof);
    setErrors(code ? { ...found, evidence: { code } } : found);
    setFormError(undefined);
    if (!values || code) {
      setFailedChecks((count) => count + 1);
      return;
    }
    setChecked(values);
    const query = new URLSearchParams(window.location.search);
    query.set("step", "review");
    window.history.pushState(null, "", `?${query}`);
  }

  function submit() {
    // The disabled button stops most double clicks; this also stops a second
    // click before React has drawn it.
    if (sent.current) {
      return;
    }
    sent.current = true;
    setFormError(undefined);
    startSending(async () => {
      try {
        const result = await submitPaymentAction(childId, invoiceId, key, draft);
        if (result.ok) {
          router.replace(`/parents/${childId}/fees?submitted=${result.id}`);
          return;
        }
        sent.current = false;
        if (result.form) {
          setFormError(result.form);
          return;
        }
        setErrors(result.errors);
        setChecked(null);
        setFailedChecks((count) => count + 1);
        window.history.back();
      } catch (error) {
        unstable_rethrow(error);
        sent.current = false;
        setFormError("failed");
      }
    });
  }

  const input = (name: Exclude<keyof PaymentDraft, "account" | "payer_note">) => ({
    value: draft[name],
    onChange: (event: { target: { value: string } }) => change(name, event.target.value),
    "aria-required": true,
    className: "h-(--button-height) bg-card",
  });

  return (
    <>
      {isReview && account && (
        <section className="flex flex-col gap-(--space-4) rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
          <h2
            ref={reviewHeading}
            tabIndex={-1}
            className="text-(length:--font-size-section) font-semibold outline-none"
          >
            {t("pay.reviewTitle")}
          </h2>
          <Details
            rows={[
              [t("receipt.invoice"), invoiceTitle],
              [t(`fees.method.${account.kind}`), accountName(account)],
              [t("pay.accountNumber"), account.number],
              [t("fees.amount"), formatMoney(checked.amount)],
              [t("pay.fields.date"), formatDate(checked.date)],
              [t("pay.fields.reference"), checked.reference],
              [t("pay.fields.payer_name"), checked.payer_name],
              [t("pay.fields.payer_phone"), checked.payer_phone],
              [t("pay.fields.evidence"), proof?.name ?? ""],
              ...(checked.payer_note ? [[t("pay.fields.payer_note"), checked.payer_note] as const] : []),
            ]}
          />
          <Warning>{t("pay.warning")}</Warning>
          {formError && (
            <div role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
              <p>{t(`pay.errors.${formError}`)}</p>
              {formError !== "failed" && (
                <TextLink href={`/parents/${childId}/fees`} className="mt-(--space-1)">
                  {t("receipt.back")}
                </TextLink>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-(--space-3)">
            <Button type="button" onClick={submit} disabled={isSending}>
              {t(isSending ? "pay.submitting" : "pay.submit")}
            </Button>
            <Button type="button" variant="outline" onClick={() => window.history.back()} disabled={isSending}>
              {t("pay.change")}
            </Button>
          </div>
        </section>
      )}

      {/* Hidden, not removed, during the review: it keeps everything that was typed. */}
      <form ref={form} hidden={isReview} onSubmit={review} noValidate>
        <div className="flex flex-col gap-(--space-6)">
          <fieldset className="flex flex-col gap-(--space-3)">
            <legend className="mb-(--space-3) text-(length:--font-size-section) font-semibold">{t("pay.method")}</legend>
            <div className="grid gap-(--space-3) @xl:grid-cols-3">
              {accounts.map((item) => (
                <label
                  key={item.id}
                  className="flex min-h-(--button-height) cursor-pointer items-center gap-(--space-3) rounded-(--button-radius) border bg-card px-(--space-3) py-(--space-2) font-medium has-checked:border-primary has-checked:bg-(--active-bg) has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                >
                  <input
                    type="radio"
                    name="account"
                    value={item.id}
                    checked={draft.account === item.id}
                    onChange={() => change("account", item.id)}
                    className="size-4 shrink-0 accent-(--brand-primary) outline-none"
                  />
                  {t(`fees.method.${item.kind}`)}
                </label>
              ))}
            </div>
          </fieldset>

          {account?.kind === "cash" && (
            <Card title={t("pay.cash")}>
              <p className="text-muted-foreground">{t("pay.cashHint")}</p>
            </Card>
          )}

          {account && account.kind !== "cash" && (
            <>
              <Card title={t("pay.accountTitle")}>
                <Details
                  rows={[
                    [t(`fees.method.${account.kind}`), accountName(account)],
                    [t("pay.accountName"), account.account_name],
                    [t("pay.accountNumber"), account.number],
                  ]}
                />
                <div className="mt-(--space-3)">
                  <Warning>{t("pay.demoAccount")}</Warning>
                </div>
              </Card>

              <Card title={t("pay.formTitle")}>
                <div className="flex flex-col gap-(--space-4)">
                  <p className="text-muted-foreground">{t("pay.formHint")}</p>
                  <Warning>{t("pay.warning")}</Warning>
                  <div className="grid items-start gap-(--space-4) @xl:grid-cols-2">
                    <FormField
                      name="amount"
                      label={t("pay.fields.amount")}
                      hint={t("pay.hints.amount", { max: formatMoney(available) })}
                      error={errorText(errors.amount)}
                    >
                      {(control) => <Input {...control} {...input("amount")} inputMode="numeric" autoComplete="off" />}
                    </FormField>
                    <FormField
                      name="date"
                      label={t("pay.fields.date")}
                      hint={t("pay.hints.date", { date: formatDate(today) })}
                      error={errorText(errors.date)}
                    >
                      {(control) => <Input {...control} {...input("date")} type="date" min={earliestDate(today)} max={today} />}
                    </FormField>
                    <FormField
                      name="reference"
                      label={t("pay.fields.reference")}
                      hint={t("pay.hints.reference")}
                      error={errorText(errors.reference)}
                    >
                      {(control) => <Input {...control} {...input("reference")} autoComplete="off" />}
                    </FormField>
                    <FormField
                      name="payer_name"
                      label={t("pay.fields.payer_name")}
                      error={errorText(errors.payer_name)}
                    >
                      {(control) => <Input {...control} {...input("payer_name")} autoComplete="name" />}
                    </FormField>
                    <FormField
                      name="payer_phone"
                      label={t("pay.fields.payer_phone")}
                      hint={t("pay.hints.payer_phone")}
                      error={errorText(errors.payer_phone)}
                    >
                      {(control) => <Input {...control} {...input("payer_phone")} type="tel" autoComplete="tel" />}
                    </FormField>
                  </div>
                  <FormField
                    name="evidence"
                    label={t("pay.fields.evidence")}
                    hint={t("pay.hints.evidence")}
                    error={errorText(errors.evidence)}
                  >
                    {/* The browser's own file control can't be translated, so a button opens it. */}
                    {(control) => (
                      <div className="flex flex-wrap items-center gap-(--space-3)">
                        <Button
                          {...control}
                          type="button"
                          variant="outline"
                          aria-labelledby={`${control.id}-label ${control.id}-action ${control.id}-file`}
                          onClick={() => fileInput.current?.click()}
                        >
                          <Upload aria-hidden />
                          <span id={`${control.id}-action`}>{t("pay.chooseFile")}</span>
                        </Button>
                        <span id={`${control.id}-file`} className="min-w-0 break-all text-muted-foreground">
                          {proof?.name ?? t("pay.noFile")}
                        </span>
                        <input
                          ref={fileInput}
                          type="file"
                          accept={PROOF_EXTENSIONS}
                          hidden
                          onChange={(event) => {
                            chooseProof(event.target.files?.[0]);
                            event.target.value = ""; // So the same file can be chosen again.
                          }}
                        />
                      </div>
                    )}
                  </FormField>
                  <FormField
                    name="payer_note"
                    label={t("pay.fields.payer_note")}
                    hint={t("pay.hints.payer_note")}
                    error={errorText(errors.payer_note)}
                  >
                    {(control) => (
                      <textarea
                        {...control}
                        rows={3}
                        value={draft.payer_note}
                        onChange={(event) => change("payer_note", event.target.value)}
                        className="w-full rounded-(--button-radius) border border-input bg-card px-2.5 py-(--space-2) outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20"
                      />
                    )}
                  </FormField>
                  <Button type="submit" className="self-start">
                    {t("pay.review")}
                  </Button>
                </div>
              </Card>
            </>
          )}
        </div>
      </form>
    </>
  );
}

function Details({ rows }: { rows: (readonly [string, string])[] }) {
  return (
    <dl className="divide-y border-y">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-(--space-4) py-(--space-2)">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 text-right font-medium wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Warning({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-(--space-2) rounded-(--button-radius) bg-(--warning-bg) px-(--space-3) py-(--space-2) font-medium text-(--warning)">
      <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {/* Whole words only: a Burmese line can otherwise end between "not" and its verb. */}
      <span>
        {children.split(" ").map((word, index) => (
          <Fragment key={index}>
            {index > 0 && " "}
            <span className="whitespace-nowrap">{word}</span>
          </Fragment>
        ))}
      </span>
    </p>
  );
}
