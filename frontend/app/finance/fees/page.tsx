"use client";
import { ArrowLeft, Copy, Plus, Send, Tags } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { LineRows, PlainSelect } from "@/components/finance/LineRows";
import { Button, Card, DataTable, Facts, FormModal, Modal, MoreMenu, NumberInput, PagedTable, PageHead, refs, StatusBadge, type Values } from "@/components/ui";
import { useAction, useApi, useLookups, type Page } from "@/lib/api";
import { today, useLang, type Ref } from "@/lib/i18n";
import { DECIDERS, OFFICE, useUser } from "@/lib/session";

type Structure = Approvable & {
  academic_year: Ref; grade: Ref; branch: Ref | null; effective_from: string; late_fee: string; grace_days: number;
  items: { id: number; category: Ref; amount: string }[]; installments: { id: number; order: number; percent: string; due_date: string; billed: number }[];
};
type Category = { id: number; name_en: string; name_my: string; kind: string; one_time: boolean; optional: boolean; income_account: Ref };

const KINDS: Record<string, [string, string]> = {
  admission: ["Admission", "ဝင်ခွင့်"], tuition: ["Tuition", "ကျောင်းလခ"], hostel: ["Hostel", "အဆောင်"], transport: ["Transport", "ကျောင်းကား"], other: ["Other", "အခြား"],
};

export default function Fees() {
  const { t, pick, money, date, digits, n, tx } = useLang();
  const { can } = useUser();
  const { run, save, busy } = useAction();
  const look = useLookups();
  const [tab, setTab] = useState<"list" | "kinds">("list");
  const [form, setForm] = useState<Values | null>(null);
  const [view, setView] = useState<Structure | null>(null);
  const [adding, setAdding] = useState(false);
  const categories = useApi<Page<Category>>(can(OFFICE) && tab === "kinds" ? "fee-categories" : null).data?.results ?? [];
  const blank = () => ({
    academic_year: look.years[0]?.id, effective_from: today(), late_fee: "0", grace_days: "7",
    items: [{ category: "", amount: "" }], installments: [{ percent: "100", due_date: "" }],
  });
  const copy = (s: Structure) => setForm({
    academic_year: s.academic_year.id, grade: s.grade.id, branch: s.branch?.id, effective_from: today(), late_fee: String(Number(s.late_fee)), grace_days: String(s.grace_days),
    items: s.items.map((i) => ({ category: i.category.id, amount: String(Number(i.amount)) })), installments: s.installments.map((i) => ({ percent: String(Number(i.percent)), due_date: i.due_date })),
  });
  return (
    <>
      <PageHead title={t("Fee prices", "ကြေးနှုန်းများ")} sub={t("What each grade pays in a year. The school admin approves a price before it is used.", "အတန်းတစ်ခုစီ တစ်နှစ်လျှင် ပေးရမည့်ကြေး။ အသုံးမပြုမီ ကျောင်းအုပ်က ခွင့်ပြုရပါမည်။")}>
        {tab === "list" && <MoreMenu items={[{ label: t("Kinds of fees", "ကြေးအမျိုးအစားများ"), icon: Tags, onClick: () => setTab("kinds"), show: can(OFFICE) }]} />}
        {can(OFFICE) && tab === "list" && <Button icon={Plus} onClick={() => setForm(blank())}>{t("New fee price", "ကြေးနှုန်းအသစ်")}</Button>}
        {can(DECIDERS) && tab === "kinds" && <Button icon={Plus} onClick={() => setAdding(true)}>{t("New kind of fee", "ကြေးအမျိုးအစားအသစ်")}</Button>}
      </PageHead>
      {tab === "kinds" && <Button look="outline" icon={ArrowLeft} className="mb-4" onClick={() => setTab("list")}>{t("Back to fee prices", "ကြေးနှုန်းများသို့ ပြန်ရန်")}</Button>}
      <Card title={tab === "kinds" ? t("Kinds of fees", "ကြေးအမျိုးအစားများ") : undefined}>
        {tab === "list" ? (
          <PagedTable<Structure>
            path="fee-structures" onRow={setView}
            columns={[
              { label: t("Grade", "အတန်း"), cell: (s) => <><button type="button" className="text-start font-bold underline-offset-4 hover:underline" onClick={() => setView(s)}>{pick(s.grade)}</button><small className="block text-muted">{[pick(s.academic_year), pick(s.branch)].filter(Boolean).join(" · ")}</small></> },
              { label: t("School fee for the year", "တစ်နှစ်စာ ကျောင်းလခ"), end: true, cell: (s) => <b>{money(s.items.filter((i) => look.fee_categories.find((c) => c.id === i.category.id)?.kind === "tuition").reduce((a, i) => a + Number(i.amount), 0))}</b> },
              { label: t("Paid in", "ပေးရန် အကြိမ်"), end: true, cell: (s) => t(`${s.installments.length} ${s.installments.length === 1 ? "part" : "parts"}`, `${n(s.installments.length)} ကြိမ်`) },
              { label: t("Status", "အခြေအနေ"), cell: (s) => <ApprovalCell item={s} label={s.status === "approved" ? ["Approved, not in use yet", "ခွင့်ပြုပြီး၊ မသုံးရသေး"] : undefined} what={`${t("Fee price for", "ကြေးနှုန်း -")} ${pick(s.grade)} · ${pick(s.academic_year)}`} /> },
              {
                label: "", end: true, cell: (s) => can(OFFICE) && (
                  <div className="flex justify-end gap-2">
                    {s.status === "approved" && <Button small icon={Send} busy={busy} onClick={() => run(`fee-structures/${s.id}/publish`, {}, ["Now in use for billing", "ငွေတောင်းခံရန် အသုံးပြုနိုင်ပါပြီ"])}>{t("Start using", "စတင်သုံးရန်")}</Button>}
                    <Button small look="outline" icon={Copy} onClick={() => copy(s)}>{t("Copy and change", "ကူးပြီးပြင်ရန်")}</Button>
                  </div>
                ),
              },
            ]}
          />
        ) : (
          <DataTable
            rows={categories}
            columns={[
              { label: t("Name", "အမည်"), cell: (c) => <b>{t(c.name_en, c.name_my)}</b> },
              { label: t("Type", "အမျိုးအစား"), cell: (c) => tx(KINDS[c.kind]) },
              { label: t("When", "အကြိမ်"), cell: (c) => c.one_time ? t("Once, with the first payment", "ပထမအကြိမ်တွင် တစ်ခါတည်း") : t("A part in every payment", "အကြိမ်တိုင်း ခွဲပေး") },
              { label: t("For", "အကျုံးဝင်သူ"), cell: (c) => c.kind === "admission" ? t("New students", "ကျောင်းသားသစ်") : c.optional ? t("Students who choose it", "ရွေးချယ်သူများသာ") : t("Everyone", "အားလုံး") },
              { label: t("Income account", "ဝင်ငွေခေါင်းစဉ်"), cell: (c) => pick(c.income_account) },
            ]}
          />
        )}
      </Card>
      {view && (
        <Modal title={`${pick(view.grade)} · ${pick(view.academic_year)}`} onClose={() => setView(null)}>
          <StatusBadge status={view.status} />
          <Facts items={[[t("In use from", "စတင်သည့်ရက်"), date(view.effective_from)], [t("Late fee", "နောက်ကျကြေး"), `${money(view.late_fee)} (${t(`after ${view.grace_days} days`, `${n(view.grace_days)} ရက်ကျော်လျှင်`)})`]]} />
          <DataTable rows={view.items} columns={[{ label: t("Fee", "ကြေး"), cell: (i) => pick(i.category) }, { label: t("Amount for the year", "တစ်နှစ်စာ"), end: true, cell: (i) => money(i.amount) }]} />
          <DataTable rows={view.installments} columns={[
            { label: t("Payment", "အကြိမ်"), cell: (i) => n(i.order) }, { label: t("Part of the fee", "ကြေး၏ ရာခိုင်နှုန်း"), end: true, cell: (i) => `${digits(Number(i.percent))}%` },
            { label: t("Pay by", "နောက်ဆုံးရက်"), cell: (i) => date(i.due_date) }, { label: t("Bills sent", "ပို့ပြီးအစောင်"), end: true, cell: (i) => n(i.billed) },
          ]} />
        </Modal>
      )}
      {form && (
        <FormModal
          wide title={t("New fee price", "ကြေးနှုန်းအသစ်")} initial={form} onClose={() => setForm(null)} submit={["Submit for approval", "ခွင့်ပြုချက်တောင်းရန်"]}
          fields={[
            { name: "academic_year", label: ["School year", "ပညာသင်နှစ်"], type: "select", options: refs(look.years, pick), required: true },
            { name: "grade", label: ["Grade", "အတန်း"], type: "select", options: refs(look.grades, pick), required: true },
            { name: "branch", label: ["Branch", "ကျောင်းခွဲ"], type: "select", options: refs(look.branches, pick), empty: t("All branches", "ကျောင်းခွဲအားလုံး"), more: true },
            { name: "effective_from", label: ["In use from", "စတင်သည့်ရက်"], type: "date", required: true, more: true },
            { name: "late_fee", label: ["Late fee", "နောက်ကျကြေး"], type: "money", required: true, more: true },
            { name: "grace_days", label: ["Days before the late fee", "နောက်ကျကြေးမကောက်မီ ရက်"], type: "number", required: true, more: true },
          ]}
          save={(v) => save("fee-structures", v, ["Sent to the school admin", "ကျောင်းအုပ်ထံ ပို့ပြီးပါပြီ"])}
        >
          {(v, set) => (
            <>
              <LineRows title={t("Fees for the whole year", "တစ်နှစ်စာ ကြေးများ")} rows={v.items as { category: string; amount: string }[]} blank={{ category: "", amount: "" }} onChange={(items) => set({ items })}>
                {(row, change) => <><PlainSelect label={t("Fee type", "ကြေးအမျိုးအစား")} value={row.category} onChange={(category) => change({ category })} options={refs(look.fee_categories, pick)} /><NumberInput money label={t("Amount", "ပမာဏ")} value={row.amount} onChange={(amount) => change({ amount })} /></>}
              </LineRows>
              <LineRows
                title={t("How it is split into payments", "ဘယ်နှစ်ကြိမ် ခွဲပေးမလဲ")} rows={v.installments as { percent: string; due_date: string }[]} blank={{ percent: "", due_date: "" }} onChange={(installments) => set({ installments })}
                foot={`${digits((v.installments as { percent: string }[]).reduce((a, i) => a + Number(i.percent), 0))}% / ${digits(100)}%`}
              >
                {(row, change) => <><NumberInput label={t("Percent", "ရာခိုင်နှုန်း")} value={row.percent} onChange={(percent) => change({ percent })} /><input type="date" aria-label={t("Due date", "နောက်ဆုံးရက်")} className="field" value={row.due_date} onChange={(e) => change({ due_date: e.target.value })} /></>}
              </LineRows>
            </>
          )}
        </FormModal>
      )}
      {adding && (
        <FormModal
          title={t("New kind of fee", "ကြေးအမျိုးအစားအသစ်")} onClose={() => setAdding(false)} save={(v) => save("fee-categories", v, ["Saved", "သိမ်းပြီးပါပြီ"])}
          fields={[
            { name: "name_my", label: ["Burmese name", "မြန်မာအမည်"], required: true }, { name: "name_en", label: ["English name", "အင်္ဂလိပ်အမည်"], required: true },
            { name: "kind", label: ["Type", "အမျိုးအစား"], type: "select", required: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })) },
            { name: "income_account", label: ["Income account", "ဝင်ငွေခေါင်းစဉ်"], type: "select", required: true, options: refs(look.accounts.filter((a) => a.type === "income"), pick) },
            { name: "one_time", label: ["Charge once, with the first payment", "ပထမအရစ်တွင် တစ်ကြိမ်သာ"], type: "check", full: true },
            { name: "optional", label: ["Only for students who choose it", "ရွေးချယ်သူများသာ"], type: "check", full: true },
          ]}
        />
      )}
    </>
  );
}
