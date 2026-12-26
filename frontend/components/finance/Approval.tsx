"use client";
import { Check, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, FormModal, Modal, StatusBadge } from "@/components/finance/ui";
import { useAction } from "@/lib/finance/api";
import { useLang, type Both, type Text } from "@/lib/finance/i18n";

export type Approval = {
  kind: string; by: Both | null; at: string; decided_by: Both | null; decided_at: string | null; note: string;
  own: boolean; needs: "admin" | "manager" | null; can_decide: boolean;
};
export type Approvable = { id: number; status: string; approval: Approval; created_at: string };

/** `what` repeats the request in the question, because an approval cannot be taken back. */
export function DecideButtons({ kind, id, what }: { kind: string; id: number; what?: ReactNode }) {
  const { t } = useLang();
  const { busy, run, save } = useAction();
  const [ask, setAsk] = useState<"yes" | "no" | null>(null);
  const close = () => setAsk(null);
  return (
    <div className="flex flex-wrap gap-2">
      <Button small icon={Check} onClick={() => setAsk("yes")}>{t("approval.approve")}</Button>
      <Button small look="outline" icon={X} onClick={() => setAsk("no")}>{t("approval.reject")}</Button>
      {ask === "yes" && (
        <Modal
          title={t("approval.approveThisRequest")} onClose={close}
          footer={<><Button look="outline" onClick={close}>{t("approval.goBack")}</Button><Button icon={Check} busy={busy} onClick={async () => { await run(`approvals/${kind}/${id}/approve`, {}, "approval.approved"); close(); }}>{t("approval.yesApprove")}</Button></>}
        >
          {what && <div className="text-(length:--font-size-section)">{what}</div>}
          <p className="text-(--text-secondary)">{t("approval.youCannotTakeBackAnApproval")}</p>
        </Modal>
      )}
      {ask === "no" && (
        <FormModal
          title={t("approval.whyIsItNotApproved")} submit={"approval.reject"} onClose={close}
          fields={[{ name: "note", label: "common.reason", type: "textarea", required: true }]}
          save={(v) => save(`approvals/${kind}/${id}/reject`, v, "approval.rejected")}
        />
      )}
    </div>
  );
}

/** Status, the people involved, and the buttons when this user may decide. */
export function ApprovalCell({ item, label, what }: { item: Approvable; label?: Text; what?: ReactNode }) {
  const { t, pick } = useLang();
  const a = item.approval;
  return (
    <div className="flex flex-col items-end gap-2 min-[701px]:items-start">
      <StatusBadge status={item.status} label={label} />
      <small className="text-(--text-secondary)">
        {item.status === "submitted"
          ? `${t("approval.from")}: ${pick(a.by)}${a.needs === "admin" && !a.can_decide ? t("approval.theSchoolAdminDecides") : ""}`
          : a.decided_by && `${t("approval.by")}: ${pick(a.decided_by)}`}
        {a.note && <span className="block">“{a.note}”</span>}
      </small>
      {a.can_decide && <DecideButtons kind={a.kind} id={item.id} what={what} />}
    </div>
  );
}
