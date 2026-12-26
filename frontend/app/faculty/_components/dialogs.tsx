"use client";

import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { RequestItem } from "@/app/faculty/_lib/types";

import { FacultyForm, type FieldSpec, type Payload } from "./FacultyForm";
import { Card, FileLink, Message, QueryState, Row, Rows, Status, Written } from "./ui";

const PANEL = "max-h-[90svh] gap-(--space-4) overflow-y-auto rounded-(--card-radius) p-(--card-padding) sm:max-w-lg";

/** A button that opens a form in a dialog and closes it after a successful save. */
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
  const { t } = useFacultyFormat();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} className="h-11 px-(--space-4) md:h-(--button-height)">
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className={PANEL}
        // A stray tap outside must not throw away what was typed.
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogTitle className="text-(length:--font-size-section) leading-normal font-semibold">{title}</DialogTitle>
        <DialogDescription className={description ? undefined : "sr-only"}>{description ?? title}</DialogDescription>
        {children(() => setOpen(false))}
        <DialogClose asChild>
          <Button variant="ghost" className="h-11 justify-self-start md:h-(--button-height)">
            {t("actions.cancel")}
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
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
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirm: string;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useFacultyFormat();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent showCloseButton={false} className={PANEL}>
        <DialogTitle className="text-(length:--font-size-section) leading-normal font-semibold">{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
        <div className="flex flex-wrap gap-(--space-3)">
          <Button onClick={onConfirm} disabled={pending} className="h-11 px-(--space-4) md:h-(--button-height)">
            {pending ? t("state.saving") : confirm}
          </Button>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={pending}
            className="h-11 px-(--space-4) md:h-(--button-height)"
          >
            {t("actions.cancel")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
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
