"use client";

// Decide one waiting request: the list row's facts, then Finance's details for
// a kind Admin knows, then Approve (optional note) or Reject (a reason is
// required). Admin re-checks no Finance rule: it shows what Finance sends
// (`can_decide`, `status`, `needs`) and Finance's own error when it refuses.
//
// - A kind Admin doesn't know (a new Finance type) makes no detail request and
//   stays decidable from the row's facts.
// - For a known kind, Approve waits for the details, so nobody approves facts
//   they haven't seen. Reject is always open.
// - A synchronous ref guards against a double press: RHF awaits the Zod
//   resolver before `mutate` runs, so a disabled button alone reaches the DOM
//   one render too late.

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { type FieldError, useForm, type UseFormReturn } from "react-hook-form";
import type { z } from "zod";

import { FormAlert } from "@/components/academics/form-errors";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  approveSchema,
  asLocale,
  financeErrorMessage,
  financeFieldError,
  formatAmount,
  formatDateTime,
  isKnownKind,
  kindLabel,
  pickLang,
  rejectSchema,
} from "@/lib/finance-oversight";
import { useApprovalDetail, useDecideApproval } from "@/services/finance-oversight";
import type { ApprovalRow, Decision } from "@/types/finance-oversight";

import { ApprovalDetails, Fact, Facts } from "./ApprovalDetails";

type NoteInput = z.input<typeof approveSchema>;
type NoteValues = z.output<typeof approveSchema>;

/** Styled like components/ui/input.tsx, at the app's field height and radius. */
const textareaClassName =
  "min-h-20 w-full min-w-0 rounded-(--button-radius) border border-input bg-transparent px-(--space-3) py-(--space-2) text-(length:--font-size-body) text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20";

export interface DecisionModalProps {
  /** The request to decide; the dialog is open while this isn't null. */
  row: ApprovalRow | null;
  onOpenChange: (open: boolean) => void;
  onDecided: (result: { decision: Decision; label: string }) => void;
  /** Where focus goes after a decision (the decided row leaves the list). */
  returnFocusTo: RefObject<HTMLElement | null>;
}

export function DecisionModal({ row, onOpenChange, onDecided, returnFocusTo }: DecisionModalProps) {
  // Keep the last row while the dialog animates closed, and start a fresh
  // dialog (review mode, empty note) each time one opens.
  const [view, setView] = useState<{ row: ApprovalRow; session: number; open: boolean } | null>(null);
  const open = row !== null;
  if (row !== null && (!view?.open || view.row !== row)) {
    setView({ row, session: (view?.session ?? 0) + 1, open: true });
  } else if (row === null && view?.open) {
    setView({ ...view, open: false });
  }

  const shown = row ?? view?.row;
  if (!shown) return null;
  return (
    <DecisionDialog
      key={view?.session ?? 0}
      row={shown}
      open={open}
      onOpenChange={onOpenChange}
      onDecided={onDecided}
      returnFocusTo={returnFocusTo}
    />
  );
}

function DecisionDialog({
  row,
  open,
  onOpenChange,
  onDecided,
  returnFocusTo,
}: Omit<DecisionModalProps, "row"> & { row: ApprovalRow; open: boolean }) {
  const t = useTranslations("admin.financeOversight");
  const tCommon = useTranslations("common");
  const locale = asLocale(useLocale());
  const known = isKnownKind(row.kind);
  const detail = useApprovalDetail(row.kind, row.id, open);
  const decide = useDecideApproval();

  const [mode, setMode] = useState<"review" | "reject">("review");
  const [pressed, setPressed] = useState<Decision | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [decided, setDecided] = useState(false);
  const inFlight = useRef(false);
  const approveFormId = useId();
  const rejectFormId = useId();

  const approveForm = useForm<NoteInput, unknown, NoteValues>({
    resolver: zodResolver(approveSchema),
    defaultValues: { note: "" },
  });
  const rejectForm = useForm<NoteInput, unknown, NoteValues>({
    resolver: zodResolver(rejectSchema),
    defaultValues: { note: "" },
  });

  // Entering reject mode puts the cursor in the reason box.
  const { setFocus: focusReason } = rejectForm;
  useEffect(() => {
    if (mode === "reject") focusReason("note");
  }, [mode, focusReason]);

  const label = t("approvals.requestLabel", { type: kindLabel(row, locale), subject: pickLang(row.subject, locale) });
  const sending = decide.isPending || approveForm.formState.isSubmitting || rejectForm.formState.isSubmitting;

  // Finance decides who may decide; Admin only reads it. The details win once loaded.
  const data = known ? detail.data : undefined;
  let blocked: string | null = null;
  if (!row.can_decide) {
    blocked = t("decision.cannotDecide");
  } else if (data && data.status !== "submitted") {
    blocked = t("decision.alreadyDecided");
  } else if (data && !data.approval.can_decide) {
    blocked = t("decision.cannotDecide");
  }
  const detailsReady = !known || detail.data !== undefined;

  function submit(decision: Decision, form: UseFormReturn<NoteInput, unknown, NoteValues>, values: NoteValues) {
    if (inFlight.current) return;
    inFlight.current = true;
    setFormError(null);
    setPressed(decision);
    decide.mutate(
      { kind: row.kind, id: row.id, decision, note: values.note },
      {
        onSuccess: () => {
          setDecided(true);
          onDecided({ decision, label });
          onOpenChange(false);
        },
        onError: (error) => {
          // The mutation already refreshes the list and the details.
          const field = financeFieldError(error, "note", locale);
          if (field) {
            form.setError("note", { type: "server", message: field }, { shouldFocus: true });
          } else {
            setFormError(financeErrorMessage(error, locale) ?? t("genericError"));
          }
        },
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  }

  function handleOpenChange(next: boolean) {
    if (!next && sending) return;
    onOpenChange(next);
  }

  function noteError(error: FieldError | undefined): string | undefined {
    if (!error?.message) return undefined;
    if (error.type === "server") return error.message;
    return error.message === "reasonRequired" || error.message === "tooLong"
      ? t(`errors.${error.message}`)
      : t("genericError");
  }

  const rejecting = mode === "reject";
  const footer = blocked ? undefined : rejecting ? (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setFormError(null);
          setMode("review");
        }}
        disabled={sending}
        className="px-(--space-4)"
      >
        {t("decision.back")}
      </Button>
      <Button type="submit" form={rejectFormId} variant="destructive" disabled={sending} className="px-(--space-4)">
        {sending && pressed === "reject" ? t("decision.sending") : t("decision.confirmReject")}
      </Button>
    </>
  ) : (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setFormError(null);
          setMode("reject");
        }}
        disabled={sending}
        className="px-(--space-4)"
      >
        {t("decision.reject")}
      </Button>
      <Button type="submit" form={approveFormId} disabled={sending || !detailsReady} className="px-(--space-4)">
        {sending && pressed === "approve" ? t("decision.sending") : t("decision.approve")}
      </Button>
    </>
  );

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={rejecting ? t("decision.rejectTitle", { item: label }) : label}
      size="lg"
      hideCloseButton={sending}
      // After a decision the row leaves the list, so focus goes to the tab's
      // filter; closing without one returns focus to the row as usual.
      returnFocusTo={decided ? returnFocusTo : undefined}
      footer={footer}
    >
      <Facts>
        <Fact label={t("decision.facts.type")}>{kindLabel(row, locale)}</Fact>
        <Fact label={t("decision.facts.what")}>{pickLang(row.subject, locale) || "—"}</Fact>
        <Fact label={t("decision.facts.amount")}>
          {row.amount === null ? "—" : t("amountKs", { amount: formatAmount(row.amount, locale) })}
        </Fact>
        <Fact label={t("decision.facts.by")}>{pickLang(row.by, locale) || "—"}</Fact>
        <Fact label={t("decision.facts.at")}>{formatDateTime(row.at, locale)}</Fact>
      </Facts>
      {row.needs === "admin" && <ToneBadge tone="warning">{t("approvals.needsYou")}</ToneBadge>}

      {!known ? (
        <p className="text-muted-foreground">{t("decision.laterUpdate")}</p>
      ) : detail.data !== undefined && isKnownKind(row.kind) ? (
        <div className="border-t pt-(--space-4)">
          <ApprovalDetails kind={row.kind} id={row.id} data={detail.data} />
        </div>
      ) : detail.isError ? (
        <div className="flex flex-col items-start gap-(--space-2) border-t pt-(--space-4)">
          <FormAlert>{financeErrorMessage(detail.error, locale) ?? t("decision.detailError")}</FormAlert>
          <Button variant="outline" onClick={() => void detail.refetch()} className="px-(--space-4)">
            {tCommon("retry")}
          </Button>
        </div>
      ) : (
        <Loading />
      )}

      {/* Outside the decidable branch: after "already decided" the refreshed
          details hide the buttons, and Finance's message must stay on screen. */}
      {formError && <FormAlert>{formError}</FormAlert>}
      {blocked ? (
        <p role="status" className="rounded-(--button-radius) bg-(--neutral-bg) px-(--space-3) py-(--space-2) text-(--neutral)">
          {blocked}
        </p>
      ) : (
        <>
          {rejecting ? (
            <NoteForm
              key="reject"
              id={rejectFormId}
              form={rejectForm}
              label={t("decision.reason")}
              hint={t("decision.reasonHint")}
              error={noteError(rejectForm.formState.errors.note)}
              onValid={(values) => submit("reject", rejectForm, values)}
            />
          ) : (
            <NoteForm
              key="approve"
              id={approveFormId}
              form={approveForm}
              label={t("decision.note")}
              optional={tCommon("optional")}
              error={noteError(approveForm.formState.errors.note)}
              onValid={(values) => submit("approve", approveForm, values)}
            />
          )}
        </>
      )}
    </Modal>
  );
}

function NoteForm({
  id,
  form,
  label,
  hint,
  optional,
  error,
  onValid,
}: {
  id: string;
  form: UseFormReturn<NoteInput, unknown, NoteValues>;
  label: string;
  hint?: string;
  optional?: string;
  error?: string;
  onValid: (values: NoteValues) => void;
}) {
  const fieldId = `${id}-note`;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <form id={id} noValidate onSubmit={form.handleSubmit(onValid)} className="flex flex-col gap-(--space-2)">
      <Label htmlFor={fieldId}>
        {label}
        {optional && <span className="font-normal text-muted-foreground">{optional}</span>}
      </Label>
      <textarea
        id={fieldId}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={textareaClassName}
        {...form.register("note")}
      />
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
    </form>
  );
}
