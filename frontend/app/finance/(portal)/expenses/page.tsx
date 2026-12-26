"use client";
import { ArrowLeft, Paperclip, Plus, Printer, Store, Wallet } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { PayoutModal } from "@/components/finance/PayoutModal";
import { Button, Card, FormModal, LinkButton, MoreMenu, PagedTable, PageHead, refs, SearchBar, StatusBadge, Tabs } from "@/components/finance/ui";
import { useAction, useLookups, url } from "@/lib/finance/api";
import { latin, today, useLang, type Ref, type Text } from "@/lib/finance/i18n";
import { DECIDERS, OFFICE } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

export type Expense = Approvable & { number: string; kind: string; category: Ref; supplier: Ref | null; date: string; description: string; amount: string; over_budget: boolean; voucher: string; paid_from: Ref | null; paid_on: string | null; reference: string };
type Supplier = { id: number; name_en: string; name_my: string; phone: string };
const KINDS: Record<string, Text> = { expense: "common.expense", purchase: "expenses.purchase", petty_cash: "expenses.pettyCash" };

type Tab = "" | "submitted" | "approved" | "paid" | "suppliers";

function Expenses() {
  const { t, tx, pick, money, date, both } = useLang();
  const { can } = useUser();
  const { save } = useAction();
  const look = useLookups();
  const params = useSearchParams();
  const asked = params.get("status");
  const [tab, setTab] = useState<Tab>(asked === "submitted" || asked === "approved" || asked === "paid" ? asked : "");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<"expense" | "supplier" | "category" | null>(params.get("do") === "new" ? "expense" : null);
  const [pay, setPay] = useState<Expense | null>(null);
  const names = [{ name: "name_my", label: "common.burmeseName" as Text, required: true }, { name: "name_en", label: "common.englishName" as Text, required: true }];
  return (
    <>
      <PageHead title={t("common.expenses")} sub={t("expenses.n1RecordWhatIsNeeded2")}>
        <MoreMenu items={[
          { label: t("common.shopsAndSuppliers"), icon: Store, onClick: () => setTab("suppliers") },
          { label: t("expenses.addAShopOrSupplier"), icon: Plus, onClick: () => setModal("supplier"), show: can(OFFICE) },
          { label: t("expenses.addAKindOfExpense"), icon: Plus, onClick: () => setModal("category"), show: can(DECIDERS) },
        ]} />
        <Button icon={Plus} onClick={() => setModal("expense")}>{t("expenses.newExpense")}</Button>
      </PageHead>
      {tab === "suppliers" ? (
        <>
          <Button look="outline" icon={ArrowLeft} className="mb-4" onClick={() => setTab("")}>{t("expenses.backToExpenses")}</Button>
          <Card title={t("common.shopsAndSuppliers")}>
            <PagedTable<Supplier> path="suppliers" columns={[{ label: t("common.name"), cell: (s) => <b>{both(s.name_en, s.name_my)}</b> }, { label: t("common.phone"), cell: (s) => s.phone ? <a href={`tel:${s.phone}`} className="font-semibold text-(--brand-primary)">{s.phone}</a> : "—" }]} />
          </Card>
        </>
      ) : (
        <>
          <Tabs value={tab} onChange={setTab} items={[{ key: "", label: t("common.all") }, { key: "submitted", label: t("common.waitingForApproval") }, { key: "approved", label: t("expenses.readyToPay") }, { key: "paid", label: t("common.paid") }]} />
          <Card>
            <div className="border-b border-(--border) p-4 sm:px-6"><SearchBar label={t("expenses.searchExpenses")} value={q} onChange={setQ} /></div>
            <PagedTable<Expense>
              path="expenses" params={{ q: latin(q), status: tab }}
              columns={[
                { label: t("expenses.whatFor"), cell: (e) => <><b>{e.description}</b><small className="block text-(--text-secondary)">{pick(e.category)} · {date(e.date)} · {e.number}</small><a href={url(`files/expense/${e.id}`)} target="_blank" className="inline-flex items-center gap-1 font-semibold text-(--brand-primary) hover:underline"><Paperclip size={15} aria-hidden />{t("expenses.seeTheBill")}</a></> },
                { label: t("common.amount"), end: true, cell: (e) => <b className="text-(length:--font-size-section)">{money(e.amount)}</b> },
                { label: t("common.status"), cell: (e) => <div className="flex flex-col items-end gap-2 min-[701px]:items-start">{e.over_budget && e.status === "submitted" && <StatusBadge status="over" tone="error" label={"expenses.moreThanTheBudget"} />}<ApprovalCell item={e} label={e.status === "approved" ? "expenses.readyToPay2" : undefined} what={<><b>{money(e.amount)}</b><br />{e.description}{e.over_budget && <><br /><span className="text-(--error)">{t("expenses.thisIsMoreThanTheBudget")}</span></>}</>} />{e.voucher && <small className="text-(--text-secondary)">{e.voucher} · {date(e.paid_on)}</small>}{e.voucher && <LinkButton small look="outline" icon={Printer} href={`/finance/print/voucher/${e.id}`} target="_blank">{t("expenses.printVoucher")}</LinkButton>}{e.status === "approved" && <Button small icon={Wallet} onClick={() => setPay(e)}>{t("expenses.pay")}</Button>}</div> },
              ]}
            />
          </Card>
        </>
      )}
      {pay && <PayoutModal title={`${t("expenses.pay")} ${pay.description}`} path={`expenses/${pay.id}/pay`} amount={pay.amount} onClose={() => setPay(null)} />}
      {modal === "expense" && (
        <FormModal
          title={t("expenses.newExpense")} initial={{ kind: "expense", date: today() }} submit={"common.sendForApproval"} onClose={() => setModal(null)}
          fields={[
            { name: "category", label: "common.kindOfExpense", type: "select", required: true, full: true, options: refs(look.expense_categories, pick) },
            { name: "description", label: "expenses.whatIsItFor", required: true, full: true },
            { name: "amount", label: "common.amountKs", type: "money", required: true },
            { name: "date", label: "common.billDate2", type: "date", required: true, max: today() },
            { name: "kind", label: "expenses.howItIsBought", more: true, type: "select", required: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })) },
            { name: "supplier", label: "expenses.shopOrSupplier", more: true, type: "select", options: refs(look.suppliers, pick) },
            { name: "event_budget", label: "common.event", more: true, type: "select", options: refs(look.event_budgets, pick), show: () => look.event_budgets.length > 0 },
            { name: "evidence", label: "expenses.pictureOfTheBillOrPdf", type: "file", required: true },
          ]}
          save={(v) => save<Expense>("expenses", v, "common.sentForApproval")}
        />
      )}
      {modal === "supplier" && <FormModal title={t("expenses.addAShopOrSupplier")} fields={[...names, { name: "phone", label: "common.phone" }]} save={(v) => save("suppliers", v, "common.saved")} onClose={() => setModal(null)} />}
      {modal === "category" && <FormModal title={t("expenses.addAKindOfExpense")} fields={[...names, { name: "account", label: "expenses.ledgerAccount", type: "select", required: true, full: true, options: refs(look.accounts.filter((a) => a.type === "expense"), pick) }]} save={(v) => save("expense-categories", v, "common.saved")} onClose={() => setModal(null)} />}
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
