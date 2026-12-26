"use client";
import { Plus, Wallet } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import type { Invoice } from "@/components/finance/InvoiceModal";
import { PayoutModal } from "@/components/finance/PayoutModal";
import { Button, Card, FormModal, PagedTable, PageHead } from "@/components/ui";
import { useAction, useApi, type Page } from "@/lib/api";
import { useLang, type Ref, type Text } from "@/lib/i18n";
import { useStudentChoice } from "@/lib/useStudentChoice";
import type { Payment } from "../collection/page";

type Correction = Approvable & { kind: string; student: Ref; payment: Ref | null; invoice: Ref | null; amount: string; reason: string; paid_from: Ref | null; paid_on: string | null };
const KINDS: Record<string, Text> = { refund: ["Give money back", "ငွေ ပြန်အမ်းရန်"], credit_note: ["Lower a bill", "ငွေတောင်းခံလွှာ လျှော့ရန်"], reversal: ["Cancel a wrong receipt", "မှားသောပြေစာ ပယ်ဖျက်ရန်"] };
const HELP: Record<string, Text> = {
  refund: ["For money the family paid beyond their bills. To give back a fee that was already used, lower its bill first.", "မိဘ ပိုပေးထားသောငွေအတွက်။ ကြေးအဖြစ် သုံးပြီးသားငွေကို ပြန်ပေးရန် ငွေတောင်းခံလွှာကို အရင်လျှော့ပါ။"],
  credit_note: ["The bill was too high. If it was already paid, the difference is kept for the student.", "တောင်းခံငွေ များသွားလျှင်။ ပေးပြီးသားဖြစ်ပါက ပိုငွေကို ကျောင်းသားအတွက် သိမ်းထားပါမည်။"],
  reversal: ["The payment was entered by mistake. Its bill becomes unpaid again.", "ငွေပေးချေမှု မှားသွင်းမိလျှင်။ ငွေတောင်းခံလွှာသည် မပေးရသေးသည့် အခြေအနေ ပြန်ဖြစ်ပါမည်။"],
};

export default function Refunds() {
  const { t, tx, pick, money, date } = useLang();
  const { save } = useAction();
  const [adding, setAdding] = useState(false);
  const [pay, setPay] = useState<Correction | null>(null);
  const choice = useStudentChoice();
  const on = (path: string) => (choice.id ? path : null);
  const receipts = useApi<Page<Payment>>(on("payments"), { student: choice.id, status: "posted", page_size: 100 }).data?.results ?? [];
  const invoices = useApi<Page<Invoice>>(on("invoices"), { student: choice.id, page_size: 100 }).data?.results ?? [];
  return (
    <>
      <PageHead title={t("Refunds and mistakes", "ငွေပြန်အမ်း၊ အမှားပြင်")} sub={t("Give money back or fix a wrong bill or receipt. Another person must approve it.", "ငွေပြန်အမ်းရန် သို့မဟုတ် မှားနေတာကို ပြင်ရန်။ အခြားသူတစ်ဦးက ခွင့်ပြုရပါမည်။")}>
        <Button icon={Plus} onClick={() => { choice.clear(); setAdding(true); }}>{t("New request", "တောင်းဆိုချက်အသစ်")}</Button>
      </PageHead>
      <Card>
        <PagedTable<Correction>
          path="corrections"
          columns={[
            { label: t("Student", "ကျောင်းသား"), cell: (c) => <><b>{pick(c.student)}</b><small className="block text-muted">{pick(c.payment ?? c.invoice)}</small></> },
            { label: t("What", "လုပ်ဆောင်ချက်"), cell: (c) => <><b>{tx(KINDS[c.kind])}</b><small className="block text-muted">{c.reason}</small></> },
            { label: t("Amount", "ပမာဏ"), end: true, cell: (c) => <b className="text-lg">{money(c.amount)}</b> },
            { label: t("Status", "အခြေအနေ"), cell: (c) => <div className="flex flex-col items-end gap-1.5 min-[701px]:items-start"><ApprovalCell item={c} what={<><b>{tx(KINDS[c.kind])}: {money(c.amount)}</b><br />{pick(c.student)} · {c.reason}</>} />{c.paid_on && <small className="text-muted">{pick(c.paid_from)} · {date(c.paid_on)}</small>}{c.kind === "refund" && c.status === "approved" && <Button small icon={Wallet} onClick={() => setPay(c)}>{t("Pay back", "ငွေပြန်ပေး")}</Button>}</div> },
          ]}
        />
      </Card>
      {pay && <PayoutModal title={t("Pay back", "ငွေပြန်ပေးရန်")} path={`corrections/${pay.id}/pay`} amount={pay.amount} evidence onClose={() => setPay(null)} />}
      {adding && (
        <FormModal
          title={t("New request", "တောင်းဆိုချက်အသစ်")} submit={["Send for approval", "ခွင့်ပြုချက်တောင်းရန်"]} onClose={() => setAdding(false)}
          fields={(v) => {
            choice.watch(v.student);
            const rows = v.kind === "refund" ? receipts.filter((p) => Number(p.unallocated) > 0) : receipts;
            return [
              { name: "kind", label: ["What do you need to do?", "ဘာလုပ်ရန် လိုပါသလဲ"], type: "choice", required: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text), note: tx(HELP[value]) })) },
              { name: "student", label: ["Student", "ကျောင်းသား"], type: "student", required: true },
              { name: "payment", label: ["Receipt", "ပြေစာ"], type: "select", required: true, full: true, show: (x) => x.kind && x.kind !== "credit_note", options: rows.map((p) => ({ value: p.id, label: `${p.number} · ${date(p.date)} · ${money(v.kind === "refund" ? p.unallocated : p.amount)}` })), hint: v.kind === "refund" && choice.id && !rows.length ? t("This student has no extra money to give back.", "ဒီကျောင်းသားတွင် ပြန်အမ်းရန် ကြိုတင်ငွေ မရှိပါ။") : undefined },
              { name: "invoice", label: ["Bill", "ငွေတောင်းခံလွှာ"], type: "select", required: true, full: true, show: (x) => x.kind === "credit_note", options: invoices.map((i) => ({ value: i.id, label: `${i.number} · ${money(i.total)}` })) },
              { name: "amount", label: ["Amount (Ks)", "ပမာဏ (ကျပ်)"], type: "money", required: true, show: (x) => x.kind !== "reversal" },
              { name: "reason", label: ["Reason", "အကြောင်းရင်း"], type: "textarea", required: true },
            ];
          }}
          save={(v) => save("corrections", { kind: v.kind, reason: v.reason, payment: v.kind === "credit_note" ? undefined : v.payment, invoice: v.kind === "credit_note" ? v.invoice : undefined, amount: v.kind === "reversal" ? undefined : v.amount }, ["Sent for approval", "ခွင့်ပြုချက် တောင်းပြီးပါပြီ"])}
        />
      )}
    </>
  );
}
