"use client";
import { Paperclip, Plus } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import type { Invoice } from "@/components/finance/InvoiceModal";
import { Button, Card, FormModal, PagedTable, PageHead, refs, SearchBar } from "@/components/ui";
import { useAction, useApi, useLookups, type Page } from "@/lib/api";
import { latin, today, useLang, type Ref, type Text } from "@/lib/i18n";
import { useStudentChoice } from "@/lib/useStudentChoice";

type Concession = Approvable & { student: Ref; kind: string; category: Ref | null; invoice: Ref | null; percent: string | null; amount: string | null; starts: string; ends: string; reason: string; evidence: boolean };
const KINDS: Record<string, Text> = { scholarship: ["Scholarship", "ပညာသင်ဆု"], sibling: ["Sibling discount", "မောင်နှမလျှော့ငွေ"], waiver: ["Fee waiver", "ကင်းလွတ်ခွင့်"], other: ["Other", "အခြား"] };

export default function Concessions() {
  const { t, tx, pick, money, digits, date } = useLang();
  const { save } = useAction();
  const look = useLookups();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const choice = useStudentChoice();
  const invoices = useApi<Page<Invoice>>(choice.id ? "invoices" : null, { student: choice.id, page_size: 100 }).data?.results ?? [];
  const year = look.years[0];
  const off = (c: Concession) => (c.percent !== null ? `${digits(Number(c.percent))}%` : money(c.amount!));
  return (
    <>
      <PageHead title={t("Discounts", "လျှော့ငွေများ")} sub={t("For scholarships, brothers and sisters, and other reasons. Once approved, it is taken off new bills by itself.", "ပညာသင်ဆု၊ မောင်နှမနှင့် အခြားအကြောင်းများအတွက်။ ခွင့်ပြုပြီး လျှော့ငွေကို ငွေတောင်းခံလွှာအသစ်များတွင် အလိုအလျောက် နုတ်ပေးပါသည်။")}>
        <Button icon={Plus} onClick={() => { choice.clear(); setAdding(true); }}>{t("New discount", "လျှော့ငွေအသစ်")}</Button>
      </PageHead>
      <Card>
        <div className="border-b border-line p-4"><SearchBar label={t("Student name", "ကျောင်းသားအမည်")} value={q} onChange={setQ} /></div>
        <PagedTable<Concession>
          path="concessions" params={{ q: latin(q) }}
          columns={[
            { label: t("Student", "ကျောင်းသား"), cell: (c) => <><b>{pick(c.student)}</b><small className="block text-muted">{c.student.code}</small></> },
            { label: t("Discount", "လျှော့ငွေ"), cell: (c) => <><b className="text-lg">{off(c)}</b><small className="block text-muted">{tx(KINDS[c.kind])} · {c.category ? pick(c.category) : t("all fees", "ကြေးအားလုံး")}</small></> },
            { label: t("Why", "အကြောင်းရင်း"), cell: (c) => <>{c.reason}<small className="block text-muted">{c.invoice ? pick(c.invoice) : `${t("until", "ကုန်ဆုံးရက်")} ${date(c.ends)}`}</small>{c.evidence && <a href={`/api/finance/files/concession/${c.id}`} target="_blank" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><Paperclip size={15} aria-hidden />{t("See the proof", "အထောက်အထား ကြည့်ရန်")}</a>}</> },
            { label: t("Status", "အခြေအနေ"), cell: (c) => <ApprovalCell item={c} what={<><b>{pick(c.student)}: {off(c)}</b><br />{tx(KINDS[c.kind])} · {c.reason}</>} /> },
          ]}
        />
      </Card>
      {adding && (
        <FormModal
          title={t("New discount", "လျှော့ငွေအသစ်")} submit={["Send for approval", "ခွင့်ပြုချက်တောင်းရန်"]} onClose={() => setAdding(false)}
          initial={{ use: "new", how: "percent", starts: today(), ends: year?.end ?? today() }}
          fields={(v) => {
            choice.watch(v.student);
            return [
              { name: "student", label: ["Student", "ကျောင်းသား"], type: "student", required: true },
              { name: "kind", label: ["Kind of discount", "လျှော့ငွေအမျိုးအစား"], type: "select", required: true, full: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })) },
              { name: "category", label: ["Which fee", "ဘယ်ကြေးအတွက်လဲ"], more: true, type: "select", options: refs(look.fee_categories, pick), empty: t("All fees", "ကြေးအားလုံး") },
              { name: "use", label: ["Use it on", "အသုံးပြုမည့်နေရာ"], more: true, type: "select", required: true, options: [{ value: "new", label: t("New bills in these dates", "ကာလအတွင်း ငွေတောင်းခံလွှာအသစ်များ") }, { value: "one", label: t("One bill already sent", "ရှိပြီးသား တစ်စောင်") }] },
              { name: "invoice", label: ["Bill", "ငွေတောင်းခံလွှာ"], more: true, type: "select", required: true, show: (x) => x.use === "one", options: invoices.map((i) => ({ value: i.id, label: `${i.number} (${money(i.balance)})` })) },
              { name: "how", label: ["How is it taken off", "ဘယ်လို လျှော့မလဲ"], type: "choice", required: true, options: [{ value: "percent", label: t("Percent (%)", "ရာခိုင်နှုန်း (%)") }, { value: "amount", label: t("Amount in Ks", "ကျပ်ငွေ") }] },
              { name: "percent", label: ["Percent", "ရာခိုင်နှုန်း"], type: "number", required: true, show: (x) => x.how === "percent" },
              { name: "amount", label: ["Amount off each bill", "တစ်စောင်စီ လျှော့ငွေ"], type: "money", required: true, show: (x) => x.how === "amount" },
              { name: "starts", label: ["From", "စတင်ရက်"], more: true, type: "date", required: true, show: (x) => x.use === "new" },
              { name: "ends", label: ["Until", "ကုန်ဆုံးရက်"], more: true, type: "date", required: true, show: (x) => x.use === "new" },
              { name: "reason", label: ["Reason", "အကြောင်းရင်း"], type: "textarea", required: true },
              { name: "evidence", label: ["Proof (picture or PDF)", "အထောက်အထား (ပုံ သို့မဟုတ် PDF)"], more: true, type: "file" },
            ];
          }}
          save={({ use, how, ...v }) => save("concessions", { ...v, student: v.student.id, invoice: use === "one" ? v.invoice : undefined, percent: how === "percent" ? v.percent : undefined, amount: how === "amount" ? v.amount : undefined }, ["Sent for approval", "ခွင့်ပြုချက် တောင်းပြီးပါပြီ"])}
        />
      )}
    </>
  );
}
