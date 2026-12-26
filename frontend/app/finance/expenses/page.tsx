"use client";
import { ArrowLeft, Paperclip, Plus, Printer, Store, Wallet } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { PayoutModal } from "@/components/finance/PayoutModal";
import { Button, Card, FormModal, LinkButton, MoreMenu, PagedTable, PageHead, refs, SearchBar, StatusBadge, Tabs } from "@/components/ui";
import { useAction, useLookups } from "@/lib/api";
import { latin, today, useLang, type Ref, type Text } from "@/lib/i18n";
import { DECIDERS, OFFICE, useUser } from "@/lib/session";

export type Expense = Approvable & { number: string; kind: string; category: Ref; supplier: Ref | null; date: string; description: string; amount: string; over_budget: boolean; voucher: string; paid_from: Ref | null; paid_on: string | null; reference: string };
type Supplier = { id: number; name_en: string; name_my: string; phone: string };
const KINDS: Record<string, Text> = { expense: ["Expense", "စရိတ်"], purchase: ["Purchase", "ဝယ်ယူမှု"], petty_cash: ["Petty cash", "အသေးသုံးငွေ"] };

type Tab = "" | "submitted" | "approved" | "paid" | "suppliers";

function Expenses() {
  const { t, tx, pick, money, date } = useLang();
  const { can } = useUser();
  const { save } = useAction();
  const look = useLookups();
  const params = useSearchParams();
  const asked = params.get("status");
  const [tab, setTab] = useState<Tab>(asked === "submitted" || asked === "approved" || asked === "paid" ? asked : "");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<"expense" | "supplier" | "category" | null>(params.get("do") === "new" ? "expense" : null);
  const [pay, setPay] = useState<Expense | null>(null);
  const names = [{ name: "name_my", label: ["Burmese name", "မြန်မာအမည်"] as Text, required: true }, { name: "name_en", label: ["English name", "အင်္ဂလိပ်အမည်"] as Text, required: true }];
  return (
    <>
      <PageHead title={t("Expenses", "စရိတ်များ")} sub={t("1. Record what is needed. 2. Someone approves it. 3. Pay it.", "၁။ လိုအပ်တာကို တင်ပါ။ ၂။ တစ်ဦးက ခွင့်ပြုပါမည်။ ၃။ ပေးချေပါ။")}>
        <MoreMenu items={[
          { label: t("Shops and suppliers", "ဆိုင်နှင့် ပေးသွင်းသူများ"), icon: Store, onClick: () => setTab("suppliers") },
          { label: t("Add a shop or supplier", "ဆိုင်/ပေးသွင်းသူ ထည့်ရန်"), icon: Plus, onClick: () => setModal("supplier"), show: can(OFFICE) },
          { label: t("Add a kind of expense", "စရိတ်အမျိုးအစား ထည့်ရန်"), icon: Plus, onClick: () => setModal("category"), show: can(DECIDERS) },
        ]} />
        <Button icon={Plus} onClick={() => setModal("expense")}>{t("New expense", "စရိတ်အသစ်")}</Button>
      </PageHead>
      {tab === "suppliers" ? (
        <>
          <Button look="outline" icon={ArrowLeft} className="mb-4" onClick={() => setTab("")}>{t("Back to expenses", "စရိတ်များသို့ ပြန်ရန်")}</Button>
          <Card title={t("Shops and suppliers", "ဆိုင်နှင့် ပေးသွင်းသူများ")}>
            <PagedTable<Supplier> path="suppliers" columns={[{ label: t("Name", "အမည်"), cell: (s) => <b>{t(s.name_en, s.name_my)}</b> }, { label: t("Phone", "ဖုန်း"), cell: (s) => s.phone ? <a href={`tel:${s.phone}`} className="font-semibold text-brand">{s.phone}</a> : "—" }]} />
          </Card>
        </>
      ) : (
        <>
          <Tabs value={tab} onChange={setTab} items={[{ key: "", label: t("All", "အားလုံး") }, { key: "submitted", label: t("Waiting for approval", "ခွင့်ပြုချက်စောင့်") }, { key: "approved", label: t("Ready to pay", "ပေးရန်") }, { key: "paid", label: t("Paid", "ပေးပြီး") }]} />
          <Card>
            <div className="border-b border-line p-4 sm:px-6"><SearchBar label={t("Search expenses", "စရိတ် ရှာရန်")} value={q} onChange={setQ} /></div>
            <PagedTable<Expense>
              path="expenses" params={{ q: latin(q), status: tab }}
              columns={[
                { label: t("What for", "ဘာအတွက်လဲ"), cell: (e) => <><b>{e.description}</b><small className="block text-muted">{pick(e.category)} · {date(e.date)} · {e.number}</small><a href={`/api/finance/files/expense/${e.id}`} target="_blank" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><Paperclip size={15} aria-hidden />{t("See the bill", "ဘောက်ချာကြည့်ရန်")}</a></> },
                { label: t("Amount", "ပမာဏ"), end: true, cell: (e) => <b className="text-lg">{money(e.amount)}</b> },
                { label: t("Status", "အခြေအနေ"), cell: (e) => <div className="flex flex-col items-end gap-1.5 min-[701px]:items-start">{e.over_budget && e.status === "submitted" && <StatusBadge status="over" tone="error" label={["More than the budget", "ဘတ်ဂျက်ထက် ပိုနေ"]} />}<ApprovalCell item={e} label={e.status === "approved" ? ["Ready to pay", "ပေးရန် အသင့်"] : undefined} what={<><b>{money(e.amount)}</b><br />{e.description}{e.over_budget && <><br /><span className="text-error">{t("This is more than the budget.", "ဘတ်ဂျက်ထက် ပိုနေပါတယ်။")}</span></>}</>} />{e.voucher && <small className="text-muted">{e.voucher} · {date(e.paid_on)}</small>}{e.voucher && <LinkButton small look="outline" icon={Printer} href={`/print/voucher/${e.id}`} target="_blank">{t("Print voucher", "ဘောက်ချာ ပုံနှိပ်ရန်")}</LinkButton>}{e.status === "approved" && <Button small icon={Wallet} onClick={() => setPay(e)}>{t("Pay", "ပေးချေရန်")}</Button>}</div> },
              ]}
            />
          </Card>
        </>
      )}
      {pay && <PayoutModal title={`${t("Pay", "ပေးချေရန်")} ${pay.description}`} path={`expenses/${pay.id}/pay`} amount={pay.amount} onClose={() => setPay(null)} />}
      {modal === "expense" && (
        <FormModal
          title={t("New expense", "စရိတ်အသစ်")} initial={{ kind: "expense", date: today() }} submit={["Send for approval", "ခွင့်ပြုချက်တောင်းရန်"]} onClose={() => setModal(null)}
          fields={[
            { name: "category", label: ["Kind of expense", "စရိတ်အမျိုးအစား"], type: "select", required: true, full: true, options: refs(look.expense_categories, pick) },
            { name: "description", label: ["What is it for", "ဘာအတွက်လဲ"], required: true, full: true },
            { name: "amount", label: ["Amount (Ks)", "ပမာဏ (ကျပ်)"], type: "money", required: true },
            { name: "date", label: ["Bill date", "ဘောက်ချာရက်စွဲ"], type: "date", required: true, max: today() },
            { name: "kind", label: ["How it is bought", "ဝယ်ယူပုံ"], more: true, type: "select", required: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })) },
            { name: "supplier", label: ["Shop or supplier", "ဆိုင်/ပေးသွင်းသူ"], more: true, type: "select", options: refs(look.suppliers, pick) },
            { name: "event_budget", label: ["Event", "ပွဲ"], more: true, type: "select", options: refs(look.event_budgets, pick), show: () => look.event_budgets.length > 0 },
            { name: "evidence", label: ["Picture of the bill (or PDF)", "ဘောက်ချာ ဓာတ်ပုံ (သို့) PDF"], type: "file", required: true },
          ]}
          save={(v) => save<Expense>("expenses", v, ["Sent for approval", "ခွင့်ပြုချက် တောင်းပြီးပါပြီ"])}
        />
      )}
      {modal === "supplier" && <FormModal title={t("Add a shop or supplier", "ဆိုင်/ပေးသွင်းသူ ထည့်ရန်")} fields={[...names, { name: "phone", label: ["Phone", "ဖုန်း"] }]} save={(v) => save("suppliers", v, ["Saved", "သိမ်းပြီးပါပြီ"])} onClose={() => setModal(null)} />}
      {modal === "category" && <FormModal title={t("Add a kind of expense", "စရိတ်အမျိုးအစား ထည့်ရန်")} fields={[...names, { name: "account", label: ["Ledger account", "စာရင်းခေါင်းစဉ်"], type: "select", required: true, full: true, options: refs(look.accounts.filter((a) => a.type === "expense"), pick) }]} save={(v) => save("expense-categories", v, ["Saved", "သိမ်းပြီးပါပြီ"])} onClose={() => setModal(null)} />}
    </>
  );
}

export default function ExpensesPage() {
  return <Suspense><Fresh /></Suspense>;
}

/** A link to this page with another student or tab starts it again, also when it is already open. */
function Fresh() {
  return <Expenses key={useSearchParams().toString()} />;
}
