"use client";
import { Check, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, FormModal, Modal, StatusBadge } from "@/components/ui";
import { useAction } from "@/lib/api";
import { useLang, type Both, type Text } from "@/lib/i18n";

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
      <Button small icon={Check} onClick={() => setAsk("yes")}>{t("Approve", "ခွင့်ပြုမည်")}</Button>
      <Button small look="outline" icon={X} onClick={() => setAsk("no")}>{t("Reject", "ခွင့်မပြုပါ")}</Button>
      {ask === "yes" && (
        <Modal
          title={t("Approve this request?", "ဒီတောင်းဆိုချက်ကို ခွင့်ပြုမလား")} onClose={close}
          footer={<><Button look="outline" onClick={close}>{t("Go back", "နောက်သို့")}</Button><Button icon={Check} busy={busy} onClick={async () => { await run(`approvals/${kind}/${id}/approve`, {}, ["Approved", "ခွင့်ပြုပြီးပါပြီ"]); close(); }}>{t("Yes, approve", "ဟုတ်ကဲ့၊ ခွင့်ပြုမည်")}</Button></>}
        >
          {what && <div className="text-lg">{what}</div>}
          <p className="text-muted">{t("You cannot take back an approval.", "ခွင့်ပြုပြီးပါက ပြန်ရုပ်သိမ်း၍ မရပါ။")}</p>
        </Modal>
      )}
      {ask === "no" && (
        <FormModal
          title={t("Why is it not approved?", "ဘာကြောင့် ခွင့်မပြုတာလဲ")} submit={["Reject", "ခွင့်မပြုပါ"]} onClose={close}
          fields={[{ name: "note", label: ["Reason", "အကြောင်းရင်း"], type: "textarea", required: true }]}
          save={(v) => save(`approvals/${kind}/${id}/reject`, v, ["Rejected", "ပယ်ချပြီးပါပြီ"])}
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
    <div className="flex flex-col items-end gap-1.5 min-[701px]:items-start">
      <StatusBadge status={item.status} label={label} />
      <small className="text-muted">
        {item.status === "submitted"
          ? `${t("From", "တင်သူ")}: ${pick(a.by)}${a.needs === "admin" && !a.can_decide ? t(" · the school admin decides", " · ကျောင်းအုပ် ဆုံးဖြတ်ရန်") : ""}`
          : a.decided_by && `${t("By", "ဆုံးဖြတ်သူ")}: ${pick(a.decided_by)}`}
        {a.note && <span className="block">“{a.note}”</span>}
      </small>
      {a.can_decide && <DecideButtons kind={a.kind} id={item.id} what={what} />}
    </div>
  );
}
