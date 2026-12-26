"use client";
import { Pencil, Plus, Power } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { Button, Card, DataTable, Facts, FormModal, Loading, PagedTable, PageHead, SearchBar, StatusBadge, Tabs } from "@/components/ui";
import { useAction, useApi } from "@/lib/api";
import { today, useLang, type Ref, type Text } from "@/lib/i18n";
import { DECIDERS, useUser } from "@/lib/session";

type Rules = Approvable & {
  effective_from: string; rounding: number; invoice_prefix: string; receipt_prefix: string; receipt_note_en: string; receipt_note_my: string;
  discount_percent_limit: string; discount_amount_limit: string; refund_limit: string; expense_limit: string;
};
type Method = { id: number; name_en: string; name_my: string; kind: string; number: string; is_active: boolean };
type Audit = { id: number; at: string; user: Ref | null; action: string; object_type: string; label: string; detail: Record<string, string> };
const KINDS: Record<string, Text> = { cash: ["Cash", "ငွေသား"], bank: ["Bank", "ဘဏ်"], wallet: ["Mobile wallet", "မိုဘိုင်းငွေ"] };
const ACTIONS: Record<string, Text> = {
  submit: ["Asked", "တောင်းဆို"], approve: ["Approved", "ခွင့်ပြု"], reject: ["Rejected", "ပယ်ချ"], post: ["Posted", "စာရင်းသွင်း"], pay: ["Paid", "ပေးချေ"], create: ["Created", "ဖန်တီး"], edit: ["Changed", "ပြင်ဆင်"],
  reverse: ["Reversed", "ပြောင်းပြန်လုပ်"], credit: ["Credited", "လျှော့ပေး"], publish: ["Published", "ထုတ်ပြန်"], close: ["Closed", "ပိတ်"], import: ["Added from a file", "ဖိုင်မှ သွင်းယူ"], export: ["Taken to Excel", "Excel ထုတ်ယူ"], record: ["Recorded", "မှတ်တမ်းတင်"],
  late_fee: ["Late fee", "နောက်ကျကြေး"], fee_options: ["Optional fees", "ရွေးချယ်ကြေး"], switch_on: ["Switched on", "ဖွင့်"], switch_off: ["Switched off", "ပိတ်"],
};

export default function SettingsPage() {
  const { t, tx, n, pick, money, digits, date, time } = useLang();
  const { can } = useUser();
  const { save, run, busy } = useAction();
  const [tab, setTab] = useState<"rules" | "methods" | "audit">("rules");
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const now = useApi<Rules>("settings/current").data;
  const methods = useApi<Method[]>(tab === "methods" ? "money-accounts" : null).data;
  const plain = (v: string) => String(Number(v));
  return (
    <>
      <PageHead title={t("Settings", "ဆက်တင်")} sub={t("Set these up once. You will not need this page every day.", "တစ်ကြိမ်သာ သတ်မှတ်ရန်။ နေ့စဉ် အသုံးပြုရန် မလိုပါ။")}>
        {tab === "rules" && now && <Button icon={Pencil} onClick={() => setEdit(true)}>{t("Change rules", "စည်းမျဉ်းပြင်ရန်")}</Button>}
        {tab === "methods" && can(DECIDERS) && <Button icon={Plus} onClick={() => setAdding(true)}>{t("Add a bank or wallet", "ဘဏ်/ဝေါလက် ထည့်ရန်")}</Button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ key: "rules", label: t("Rules", "စည်းမျဉ်းများ") }, { key: "methods", label: t("Cash, bank and wallets", "ငွေသား၊ ဘဏ်၊ ဝေါလက်") }, ...(can(DECIDERS) ? [{ key: "audit" as const, label: t("Who did what", "ဘယ်သူ ဘာလုပ်ခဲ့သလဲ") }] : [])]} />
      {tab === "rules" && (!now ? <Loading /> : (
        <div className="space-y-5">
          <Card pad title={t("In use now", "လက်ရှိအသုံးပြုနေသည်")}>
            <Facts items={[
              [t("Currency", "ငွေကြေး"), t("Myanmar kyat (MMK)", "မြန်မာကျပ် (MMK)")], [t("Round amounts to the nearest", "ငွေကို အနီးစပ်ဆုံး"), money(now.rounding)],
              [t("Bill number", "ငွေတောင်းခံလွှာအမှတ်"), `${now.invoice_prefix}-2026-00001`], [t("Receipt number", "ပြေစာအမှတ်"), `${now.receipt_prefix}-2026-00001`],
              [t("Manager may approve discounts up to", "မန်နေဂျာ ခွင့်ပြုနိုင်သော လျှော့ငွေ"), `${digits(Number(now.discount_percent_limit))}% / ${money(now.discount_amount_limit)}`],
              [t("Manager may approve refunds up to", "မန်နေဂျာ ခွင့်ပြုနိုင်သော ပြန်အမ်းငွေ"), money(now.refund_limit)], [t("Manager may approve expenses up to", "မန်နေဂျာ ခွင့်ပြုနိုင်သော စရိတ်"), money(now.expense_limit)],
              [t("Text on receipts", "ပြေစာပါ စာသား"), t(now.receipt_note_en, now.receipt_note_my) || "—"],
            ]} />
          </Card>
          <Card title={t("Changes over time", "ပြောင်းလဲမှုမှတ်တမ်း")}><PagedTable<Rules> path="settings" columns={[{ label: t("In use from", "စတင်သည့်ရက်"), cell: (s) => <b>{date(s.effective_from)}</b> }, { label: t("Round to", "အနီးစပ်ဆုံး"), end: true, cell: (s) => n(s.rounding) }, { label: t("Expense limit", "စရိတ်ကန့်သတ်"), end: true, cell: (s) => money(s.expense_limit) }, { label: t("Status", "အခြေအနေ"), cell: (s) => <ApprovalCell item={s} what={`${t("New rules from", "စည်းမျဉ်းအသစ် စတင်ရက်")} ${date(s.effective_from)}`} /> }]} /></Card>
        </div>
      ))}
      {tab === "methods" && <Card>{!methods ? <Loading /> : <DataTable rows={methods} columns={[
        { label: t("Name", "အမည်"), cell: (m) => <b>{t(m.name_en, m.name_my)}</b> }, { label: t("Type", "အမျိုးအစား"), cell: (m) => tx(KINDS[m.kind]) }, { label: t("Account number", "စာရင်းအမှတ်"), cell: (m) => m.number || "—" }, { label: t("Status", "အခြေအနေ"), cell: (m) => <StatusBadge status={m.is_active ? "active" : "off"} /> },
        { label: "", end: true, cell: (m) => can(DECIDERS) && <Button small look="outline" icon={Power} busy={busy} onClick={() => run(`money-accounts/${m.id}/toggle`, {}, ["Saved", "သိမ်းပြီးပါပြီ"])}>{m.is_active ? t("Switch off", "ပိတ်ရန်") : t("Switch on", "ဖွင့်ရန်")}</Button> },
      ]} />}</Card>}
      {tab === "audit" && (
        <Card>
          <div className="border-b border-line p-4"><SearchBar label={t("Person or record", "လူ သို့မဟုတ် မှတ်တမ်း")} value={q} onChange={setQ} /></div>
          <PagedTable<Audit> path="audit" params={{ q }} columns={[
            { label: t("When", "အချိန်"), cell: (a) => <>{date(a.at)}<small className="block text-muted">{time(a.at)}</small></> }, { label: t("Who", "ဘယ်သူ"), cell: (a) => <b>{pick(a.user)}</b> }, { label: t("Action", "လုပ်ဆောင်ချက်"), cell: (a) => tx(ACTIONS[a.action] ?? [a.action, a.action]) },
            { label: t("Record", "မှတ်တမ်း"), cell: (a) => <>{a.label}<small className="block text-muted">{Object.entries(a.detail).map(([k, v]) => `${k}: ${v}`).join(" · ")}</small></> },
          ]} />
        </Card>
      )}
      {edit && now && (
        <FormModal
          title={t("Change rules", "စည်းမျဉ်းပြင်ရန်")} submit={["Submit for approval", "ခွင့်ပြုချက်တောင်းရန်"]} onClose={() => setEdit(false)}
          initial={{ effective_from: today(), rounding: String(now.rounding), invoice_prefix: now.invoice_prefix, receipt_prefix: now.receipt_prefix, receipt_note_en: now.receipt_note_en, receipt_note_my: now.receipt_note_my, discount_percent_limit: plain(now.discount_percent_limit), discount_amount_limit: plain(now.discount_amount_limit), refund_limit: plain(now.refund_limit), expense_limit: plain(now.expense_limit) }}
          fields={[
            { name: "effective_from", label: ["In use from", "စတင်သည့်ရက်"], type: "date", required: true, min: today() }, { name: "rounding", label: ["Round amounts to", "အနီးစပ်ဆုံး"], type: "select", required: true, options: [1, 10, 50, 100].map((value) => ({ value, label: money(value) })) },
            { name: "invoice_prefix", label: ["Bill letters", "ငွေတောင်းခံလွှာ ရှေ့စာလုံး"], required: true }, { name: "receipt_prefix", label: ["Receipt letters", "ပြေစာ ရှေ့စာလုံး"], required: true },
            { name: "discount_percent_limit", label: ["Manager's discount limit (%)", "မန်နေဂျာ လျှော့ငွေကန့်သတ် (%)"], type: "number", required: true }, { name: "discount_amount_limit", label: ["Manager's discount limit (Ks)", "မန်နေဂျာ လျှော့ငွေကန့်သတ် (ကျပ်)"], type: "money", required: true },
            { name: "refund_limit", label: ["Manager's refund limit", "မန်နေဂျာ ပြန်အမ်းငွေကန့်သတ်"], type: "money", required: true }, { name: "expense_limit", label: ["Manager's expense limit", "မန်နေဂျာ စရိတ်ကန့်သတ်"], type: "money", required: true },
            { name: "receipt_note_my", label: ["Text on receipts, Burmese", "ပြေစာပါ စာသား (မြန်မာ)"], full: true }, { name: "receipt_note_en", label: ["Text on receipts, English", "ပြေစာပါ စာသား (အင်္ဂလိပ်)"], full: true },
          ]}
          save={(v) => save("settings", v, ["Sent to the school admin", "ကျောင်းအုပ်ထံ ပို့ပြီးပါပြီ"])}
        />
      )}
      {adding && <FormModal title={t("Add a bank or wallet", "ဘဏ်/ဝေါလက် ထည့်ရန်")} initial={{ is_active: true }} onClose={() => setAdding(false)} save={(v) => save("money-accounts", v, ["Saved", "သိမ်းပြီးပါပြီ"])} fields={[
        { name: "name_my", label: ["Burmese name", "မြန်မာအမည်"], required: true }, { name: "name_en", label: ["English name", "အင်္ဂလိပ်အမည်"], required: true },
        { name: "kind", label: ["Type", "အမျိုးအစား"], type: "select", required: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })) }, { name: "number", label: ["Account or phone number", "စာရင်း/ဖုန်းအမှတ်"] },
      ]} />}
    </>
  );
}
