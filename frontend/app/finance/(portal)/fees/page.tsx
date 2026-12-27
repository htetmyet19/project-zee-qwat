"use client";
import { ArrowLeft, Copy, Plus, Send, Tags } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { LineRows, PlainSelect } from "@/components/finance/LineRows";
import { Button, Card, DataTable, Facts, FormModal, Modal, MoreMenu, NumberInput, PagedTable, PageHead, refs, StatusBadge, TextInput, type Values } from "@/components/finance/ui";
import { currentYear, useAction, useApi, useLookups, type Page } from "@/lib/finance/api";
import { today, useLang, type Ref, type Text } from "@/lib/finance/i18n";
import { DECIDERS, OFFICE } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

type Structure = Approvable & {
  academic_year: Ref; grade: Ref; effective_from: string; late_fee: string; grace_days: number; part_year: boolean;
  items: { id: number; category: Ref; amount: string }[]; installments: { id: number; order: number; percent: string; due_date: string; billed: number }[];
};
type Category = { id: number; name_en: string; name_my: string; kind: string; one_time: boolean; optional: boolean; income_account: Ref };

const KINDS: Record<string, Text> = {
  admission: "fees.admission", tuition: "fees.tuition", hostel: "fees.hostel", transport: "fees.transport", other: "common.other",
};

export default function Fees() {
  const { t, pick, money, date, digits, n, tx, both } = useLang();
  const { can } = useUser();
  const { run, save, busy } = useAction();
  const look = useLookups();
  const [tab, setTab] = useState<"list" | "kinds">("list");
  const [form, setForm] = useState<Values | null>(null);
  const [view, setView] = useState<Structure | null>(null);
  const [adding, setAdding] = useState(false);
  const categories = useApi<Page<Category>>(can(OFFICE) && tab === "kinds" ? "fee-categories" : null).data?.results ?? [];
  const blank = () => ({
    academic_year: currentYear(look)?.id, effective_from: today(), late_fee: "0", grace_days: "7", part_year: true,
    items: [{ category: "", amount: "" }], installments: [{ percent: "100", due_date: "" }],
  });
  const copy = (s: Structure) => setForm({
    academic_year: s.academic_year.id, grade: s.grade.id, effective_from: today(), late_fee: String(Number(s.late_fee)), grace_days: String(s.grace_days), part_year: s.part_year,
    items: s.items.map((i) => ({ category: i.category.id, amount: String(Number(i.amount)) })), installments: s.installments.map((i) => ({ percent: String(Number(i.percent)), due_date: i.due_date })),
  });
  return (
    <>
      <PageHead title={t("fees.feePrices")} sub={t("fees.whatEachGradePaysInA")}>
        {tab === "list" && <MoreMenu items={[{ label: t("fees.kindsOfFees"), icon: Tags, onClick: () => setTab("kinds"), show: can(OFFICE) }]} />}
        {can(OFFICE) && tab === "list" && <Button icon={Plus} onClick={() => setForm(blank())}>{t("fees.newFeePrice")}</Button>}
        {can(DECIDERS) && tab === "kinds" && <Button icon={Plus} onClick={() => setAdding(true)}>{t("fees.newKindOfFee")}</Button>}
      </PageHead>
      {tab === "kinds" && <Button look="outline" icon={ArrowLeft} className="mb-4" onClick={() => setTab("list")}>{t("fees.backToFeePrices")}</Button>}
      <Card title={tab === "kinds" ? t("fees.kindsOfFees") : undefined}>
        {tab === "list" ? (
          <PagedTable<Structure>
            path="fee-structures" onRow={setView}
            columns={[
              { label: t("common.grade"), cell: (s) => <><button type="button" className="text-start font-bold underline-offset-4 hover:underline" onClick={() => setView(s)}>{pick(s.grade)}</button><small className="block text-(--text-secondary)">{pick(s.academic_year)}</small></> },
              { label: t("fees.schoolFeeForTheYear"), end: true, cell: (s) => <b>{money(s.items.filter((i) => look.fee_categories.find((c) => c.id === i.category.id)?.kind === "tuition").reduce((a, i) => a + Number(i.amount), 0))}</b> },
              { label: t("fees.paidIn"), end: true, cell: (s) => t("fees.parts", { installments: n(s.installments.length) }) },
              { label: t("common.status"), cell: (s) => <ApprovalCell item={s} label={s.status === "approved" ? "fees.approvedNotInUseYet" : undefined} what={`${t("fees.feePriceFor")} ${pick(s.grade)} · ${pick(s.academic_year)}`} /> },
              {
                label: "", end: true, cell: (s) => can(OFFICE) && (
                  <div className="flex justify-end gap-2">
                    {s.status === "approved" && <Button small icon={Send} busy={busy} onClick={() => run(`fee-structures/${s.id}/publish`, {}, "fees.nowInUseForBilling")}>{t("fees.startUsing")}</Button>}
                    <Button small look="outline" icon={Copy} onClick={() => copy(s)}>{t("fees.copyAndChange")}</Button>
                  </div>
                ),
              },
            ]}
          />
        ) : (
          <DataTable
            rows={categories}
            columns={[
              { label: t("common.name"), cell: (c) => <b>{both(c.name_en, c.name_my)}</b> },
              { label: t("common.type"), cell: (c) => tx(KINDS[c.kind]) },
              { label: t("fees.when"), cell: (c) => c.one_time ? t("fees.onceWithTheFirstPayment") : t("fees.aPartInEveryPayment") },
              { label: t("fees.for"), cell: (c) => c.kind === "admission" ? t("fees.newStudents") : c.optional ? t("fees.studentsWhoChooseIt") : t("fees.everyone") },
              { label: t("fees.incomeAccount"), cell: (c) => pick(c.income_account) },
            ]}
          />
        )}
      </Card>
      {view && (
        <Modal title={`${pick(view.grade)} · ${pick(view.academic_year)}`} onClose={() => setView(null)}>
          <StatusBadge status={view.status} />
          <Facts items={[[t("common.inUseFrom"), date(view.effective_from)], [t("common.lateFee"), `${money(view.late_fee)} (${t("fees.afterDays", { graceDays: n(view.grace_days) })})`], [t("fees.joinsDuringTheYear"), t(view.part_year ? "fees.paysFromThatMonth" : "fees.paysTheWholeYear")]]} />
          <DataTable rows={view.items} columns={[{ label: t("fees.fee"), cell: (i) => pick(i.category) }, { label: t("fees.amountForTheYear"), end: true, cell: (i) => money(i.amount) }]} />
          <DataTable rows={view.installments} columns={[
            { label: t("fees.payment"), cell: (i) => n(i.order) }, { label: t("fees.partOfTheFee"), end: true, cell: (i) => `${digits(Number(i.percent))}%` },
            { label: t("common.payBy"), cell: (i) => date(i.due_date) }, { label: t("fees.billsSent"), end: true, cell: (i) => n(i.billed) },
          ]} />
        </Modal>
      )}
      {form && (
        <FormModal
          wide title={t("fees.newFeePrice")} initial={form} onClose={() => setForm(null)} submit={"common.submitForApproval"}
          fields={[
            { name: "academic_year", label: "common.schoolYear", type: "select", options: refs(look.years, pick), required: true },
            { name: "grade", label: "common.grade", type: "select", options: refs(look.grades, pick), required: true },
            { name: "effective_from", label: "common.inUseFrom", type: "date", required: true, more: true },
            { name: "late_fee", label: "common.lateFee", type: "money", required: true, more: true },
            { name: "grace_days", label: "fees.daysBeforeTheLateFee", type: "number", required: true, more: true },
            { name: "part_year", label: "fees.payFromTheMonthOfJoining", type: "check", full: true, more: true },
          ]}
          save={(v) => save("fee-structures", v, "common.sentToTheSchoolAdmin")}
        >
          {(v, set) => (
            <>
              <LineRows title={t("fees.feesForTheWholeYear")} rows={v.items as { category: string; amount: string }[]} blank={{ category: "", amount: "" }} onChange={(items) => set({ items })}>
                {(row, change) => <><PlainSelect label={t("common.feeType")} value={row.category} onChange={(category) => change({ category })} options={refs(look.fee_categories, pick)} /><NumberInput money label={t("common.amount")} value={row.amount} onChange={(amount) => change({ amount })} /></>}
              </LineRows>
              <LineRows
                title={t("fees.howItIsSplitIntoPayments")} rows={v.installments as { percent: string; due_date: string }[]} blank={{ percent: "", due_date: "" }} onChange={(installments) => set({ installments })}
                foot={`${digits((v.installments as { percent: string }[]).reduce((a, i) => a + Number(i.percent), 0))}% / ${digits(100)}%`}
              >
                {(row, change) => <><NumberInput label={t("common.percent")} value={row.percent} onChange={(percent) => change({ percent })} /><TextInput type="date" aria-label={t("fees.dueDate")} value={row.due_date} onChange={(e) => change({ due_date: e.target.value })} /></>}
              </LineRows>
            </>
          )}
        </FormModal>
      )}
      {adding && (
        <FormModal
          title={t("fees.newKindOfFee")} onClose={() => setAdding(false)} save={(v) => save("fee-categories", v, "common.saved")}
          fields={[
            { name: "name_my", label: "common.burmeseName", required: true }, { name: "name_en", label: "common.englishName", required: true },
            { name: "kind", label: "common.type", type: "select", required: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })) },
            { name: "income_account", label: "fees.incomeAccount", type: "select", required: true, options: refs(look.accounts.filter((a) => a.type === "income"), pick) },
            { name: "one_time", label: "fees.chargeOnceWithTheFirstPayment", type: "check", full: true },
            { name: "optional", label: "fees.onlyForStudentsWhoChooseIt", type: "check", full: true },
          ]}
        />
      )}
    </>
  );
}
