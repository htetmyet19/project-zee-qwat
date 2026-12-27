"use client";
import { Pencil, Plus, Power } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { MethodForm, type Method } from "@/components/finance/MethodForm";
import { QrPicture } from "@/components/finance/QrPicture";
import { Button, Card, DataTable, Facts, FormModal, Loading, PagedTable, PageHead, SearchBar, StatusBadge, Tabs } from "@/components/finance/ui";
import { useAction, useApi } from "@/lib/finance/api";
import { today, useLang, type Ref, type Text } from "@/lib/finance/i18n";
import { DECIDERS } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

type Rules = Approvable & {
  effective_from: string; rounding: number; invoice_prefix: string; receipt_prefix: string; receipt_note_en: string; receipt_note_my: string;
  discount_percent_limit: string; discount_amount_limit: string; refund_limit: string; expense_limit: string;
};
type Audit = { id: number; at: string; user: Ref | null; action: string; object_type: string; label: string; detail: Record<string, string> };
const KINDS: Record<string, Text> = { cash: "common.cash", bank: "settings.bank", wallet: "settings.mobileWallet" };
const ACTIONS: Record<string, Text> = {
  submit: "settings.asked", approve: "settings.approved", reject: "settings.rejected", post: "settings.posted", pay: "settings.paid", create: "settings.created", edit: "settings.changed",
  reverse: "settings.reversed", credit: "settings.credited", publish: "settings.published", close: "settings.closed", import: "settings.addedFromAFile", export: "settings.takenToExcel", record: "settings.recorded",
  password: "settings.changedOwnPassword", late_fee: "common.lateFee", fee_options: "settings.optionalFees", switch_on: "settings.switchedOn", switch_off: "settings.switchedOff",
};

export default function SettingsPage() {
  const { t, tx, n, pick, money, digits, date, time, both } = useLang();
  const { can } = useUser();
  const { save, run, busy } = useAction();
  const [tab, setTab] = useState<"rules" | "methods" | "audit">("rules");
  const [edit, setEdit] = useState(false);
  const [changing, setChanging] = useState<Method | "new" | null>(null);
  const [q, setQ] = useState("");
  const now = useApi<Rules>("settings/current").data;
  const methods = useApi<Method[]>(tab === "methods" ? "money-accounts" : null).data;
  const plain = (v: string) => String(Number(v));
  return (
    <>
      <PageHead title={t("settings.settings")} sub={t("settings.setTheseUpOnceYouWill")}>
        {tab === "rules" && now && <Button icon={Pencil} onClick={() => setEdit(true)}>{t("settings.changeRules")}</Button>}
        {tab === "methods" && can(DECIDERS) && <Button icon={Plus} onClick={() => setChanging("new")}>{t("settings.addAPaymentMethod")}</Button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ key: "rules", label: t("settings.rules") }, { key: "methods", label: t("settings.paymentMethods") }, ...(can(DECIDERS) ? [{ key: "audit" as const, label: t("settings.whoDidWhat") }] : [])]} />
      {tab === "rules" && (!now ? <Loading /> : (
        <div className="space-y-6">
          <Card pad title={t("settings.inUseNow")}>
            <Facts items={[
              [t("settings.currency"), t("settings.myanmarKyatMmk")], [t("settings.roundAmountsToTheNearest"), money(now.rounding)],
              [t("settings.billNumber"), `${now.invoice_prefix}-2026-00001`], [t("common.receiptNumber"), `${now.receipt_prefix}-2026-00001`],
              [t("settings.managerMayApproveDiscountsUpTo"), `${digits(Number(now.discount_percent_limit))}% / ${money(now.discount_amount_limit)}`],
              [t("settings.managerMayApproveRefundsUpTo"), money(now.refund_limit)], [t("settings.managerMayApproveExpensesUpTo"), money(now.expense_limit)],
              [t("settings.textOnReceipts"), both(now.receipt_note_en, now.receipt_note_my) || "—"],
            ]} />
          </Card>
          <Card title={t("settings.changesOverTime")}><PagedTable<Rules> path="settings" columns={[{ label: t("common.inUseFrom"), cell: (s) => <b>{date(s.effective_from)}</b> }, { label: t("settings.roundTo"), end: true, cell: (s) => n(s.rounding) }, { label: t("settings.expenseLimit"), end: true, cell: (s) => money(s.expense_limit) }, { label: t("common.status"), cell: (s) => <ApprovalCell item={s} what={`${t("settings.newRulesFrom")} ${date(s.effective_from)}`} /> }]} /></Card>
        </div>
      ))}
      {tab === "methods" && <Card>{!methods ? <Loading /> : <DataTable rows={methods} columns={[
        { label: t("common.name"), cell: (m) => <b>{both(m.name_en, m.name_my)}</b> }, { label: t("common.type"), cell: (m) => tx(KINDS[m.kind]) }, { label: t("settings.accountNumber"), cell: (m) => m.number || "—" }, { label: t("settings.qrCode"), cell: (m) => m.qr ? <QrPicture account={{ id: m.id, en: m.name_en, my: m.name_my }} size={64} /> : "—" }, { label: t("common.status"), cell: (m) => <StatusBadge status={m.is_active ? "active" : "off"} /> },
        { label: "", end: true, cell: (m) => can(DECIDERS) && <span className="flex flex-wrap justify-end gap-2"><Button small look="outline" icon={Pencil} onClick={() => setChanging(m)}>{t("settings.change")}</Button><Button small look="outline" icon={Power} busy={busy} onClick={() => run(`money-accounts/${m.id}/toggle`, {}, "common.saved")}>{m.is_active ? t("settings.switchOff") : t("settings.switchOn")}</Button></span> },
      ]} />}</Card>}
      {tab === "audit" && (
        <Card>
          <div className="border-b border-(--border) p-4"><SearchBar label={t("settings.personOrRecord")} value={q} onChange={setQ} /></div>
          <PagedTable<Audit> path="audit" params={{ q }} columns={[
            { label: t("settings.when"), cell: (a) => <>{date(a.at)}<small className="block text-(--text-secondary)">{time(a.at)}</small></> }, { label: t("settings.who"), cell: (a) => <b>{pick(a.user)}</b> }, { label: t("settings.action"), cell: (a) => tx(ACTIONS[a.action] ?? [a.action, a.action]) },
            { label: t("settings.record"), cell: (a) => <>{a.label}<small className="block text-(--text-secondary)">{Object.entries(a.detail).map(([k, v]) => `${k}: ${v}`).join(" · ")}</small></> },
          ]} />
        </Card>
      )}
      {edit && now && (
        <FormModal
          title={t("settings.changeRules")} submit={"common.submitForApproval"} onClose={() => setEdit(false)}
          initial={{ effective_from: today(), rounding: String(now.rounding), invoice_prefix: now.invoice_prefix, receipt_prefix: now.receipt_prefix, receipt_note_en: now.receipt_note_en, receipt_note_my: now.receipt_note_my, discount_percent_limit: plain(now.discount_percent_limit), discount_amount_limit: plain(now.discount_amount_limit), refund_limit: plain(now.refund_limit), expense_limit: plain(now.expense_limit) }}
          fields={[
            { name: "effective_from", label: "common.inUseFrom", type: "date", required: true, min: today() }, { name: "rounding", label: "settings.roundAmountsTo", type: "select", required: true, options: [1, 10, 50, 100].map((value) => ({ value, label: money(value) })) },
            { name: "invoice_prefix", label: "settings.billLetters", required: true }, { name: "receipt_prefix", label: "settings.receiptLetters", required: true },
            { name: "discount_percent_limit", label: "settings.managersDiscountLimit", type: "number", required: true }, { name: "discount_amount_limit", label: "settings.managersDiscountLimitKs", type: "money", required: true },
            { name: "refund_limit", label: "settings.managersRefundLimit", type: "money", required: true }, { name: "expense_limit", label: "settings.managersExpenseLimit", type: "money", required: true },
            { name: "receipt_note_my", label: "settings.textOnReceiptsBurmese", full: true }, { name: "receipt_note_en", label: "settings.textOnReceiptsEnglish", full: true },
          ]}
          save={(v) => save("settings", v, "common.sentToTheSchoolAdmin")}
        />
      )}
      {changing && <MethodForm method={changing === "new" ? undefined : changing} methods={methods ?? []} onClose={() => setChanging(null)} />}
    </>
  );
}
