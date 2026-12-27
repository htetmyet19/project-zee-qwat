"use client";

import { type ReactNode, type RefObject, useRef, useState } from "react";

import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { RequestItem } from "@/app/faculty/_lib/types";

import { FacultyForm, type FieldSpec, type Payload } from "./FacultyForm";
import { Card, FileLink, Message, QueryState, Row, Rows, Status, Written } from "./ui";

/**
 * A button that opens a form in a window and closes it after a successful save.
 * Once something is typed, only Cancel closes it: a stray tap outside must not
 * throw a teacher's work away.
 */
export function FormDialog({
  trigger,
  title,
  description,
  variant = "outline",
  children,
}: {
  trigger: string;
  title: string;
  description?: string;
  variant?: "default" | "outline";
  children: (close: () => void) => ReactNode;
}) {
  const { common } = useFacultyFormat();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  function change(next: boolean) {
    setOpen(next);
    setTyped(false);
  }
  return (
    <>
      <Button
        ref={button}
        variant={variant}
        onClick={() => change(true)}
        className="h-11 px-(--space-4) md:h-(--button-height)"
      >
        {trigger}
      </Button>
      <Modal
        open={open}
        onOpenChange={(next) => !typed && change(next)}
        title={title}
        description={description}
        hideCloseButton
        returnFocusTo={button}
      >
        <div className="contents" onInput={() => setTyped(true)}>
          {children(() => change(false))}
        </div>
        <Button variant="ghost" onClick={() => change(false)} className="h-11 self-start md:h-(--button-height)">
          {common("cancel")}
        </Button>
      </Modal>
    </>
  );
}

/** Asks once more before something that cannot be undone. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirm,
  pending,
  onConfirm,
  onClose,
  returnFocusTo,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirm: string;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  /** The button that opened it, so keyboard users carry on from there. */
  returnFocusTo: RefObject<HTMLButtonElement | null>;
  children?: ReactNode;
}) {
  const { t, common } = useFacultyFormat();
  return (
    <Modal
      open={open}
      onOpenChange={(next) => !next && !pending && onClose()}
      title={title}
      description={description}
      hideCloseButton
      returnFocusTo={returnFocusTo}
      footer={
        <>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={pending}
            className="h-11 px-(--space-4) md:h-(--button-height)"
          >
            {common("cancel")}
          </Button>
          <Button onClick={onConfirm} disabled={pending} className="h-11 px-(--space-4) md:h-(--button-height)">
            {pending ? t("state.saving") : confirm}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

/** "Ask Admin for something": every kind shares the reason field and the pending → decided life cycle. */
export function RequestDialog({
  kind,
  fields = [],
  values = {},
  trigger,
  title,
  description,
  variant,
}: {
  kind: string;
  fields?: FieldSpec[];
  /** Values the page already knows, e.g. which lesson. */
  values?: Payload;
  trigger: string;
  title: string;
  description?: string;
  variant?: "default" | "outline";
}) {
  const { t } = useFacultyFormat();
  const request = useSend();
  return (
    <FormDialog
      trigger={trigger}
      title={title}
      description={description ?? t("requests.adminDecides")}
      variant={variant}
    >
      {(close) => (
        <FacultyForm
          fields={[...fields, { name: "reason", label: t("requests.reason"), type: "textarea", maxLength: 2000 }]}
          submitLabel={t("requests.send")}
          onSubmit={(payload) =>
            request.mutateAsync({ method: "POST", path: "requests/", body: { kind, ...values, ...payload } })
          }
          onDone={close}
        />
      )}
    </FormDialog>
  );
}

export function RequestRow({ item, children }: { item: RequestItem; children?: ReactNode }) {
  const { t, dateTime } = useFacultyFormat();
  return (
    <Row className="items-start">
      <div className="min-w-0 flex-1 basis-60">
        {children}
        <Written>{item.reason}</Written>
        {item.file && <FileLink file={item.file} />}
        {item.decision_note && (
          <p className="mt-(--space-1)">
            <span className="font-medium">{t("requests.adminNote")}</span> {item.decision_note}
          </p>
        )}
        <p className="text-(length:--font-size-caption) text-muted-foreground">{dateTime(item.created_at)}</p>
      </div>
      <Status value={item.status} />
    </Row>
  );
}

/** The teacher's own requests of one kind, newest first. Nothing is shown until there is one. */
export function RequestHistory({
  kind,
  title,
  describe,
}: {
  kind: string;
  title: string;
  describe?: (item: RequestItem) => ReactNode;
}) {
  const { t } = useFacultyFormat();
  const query = useFacultyQuery<RequestItem[]>(`requests/?kind=${kind}`);
  if (!query.isError && !query.data?.length) {
    return null;
  }
  return (
    <Card title={title}>
      <QueryState query={query}>
        {(items) => (
          <>
            {items.some((item) => item.status === "pending") && (
              <Message tone="info">{t("requests.pendingHint")}</Message>
            )}
            <Rows>
              {items.map((item) => (
                <RequestRow key={item.id} item={item}>
                  {describe?.(item)}
                </RequestRow>
              ))}
            </Rows>
          </>
        )}
      </QueryState>
    </Card>
  );
}
