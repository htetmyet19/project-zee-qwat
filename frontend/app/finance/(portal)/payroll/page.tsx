"use client";
import { ArrowLeft, Pencil, Plus, Printer, RefreshCw, Send, Wallet } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { PayoutModal } from "@/components/finance/PayoutModal";
import { Button, Card, DataTable, FormModal, LinkButton, Loading, PagedTable, PageHead, refs, Steps, Tabs } from "@/components/finance/ui";
import { useAction, useApi, useLookups } from "@/lib/finance/api";
import { today, useLang, type Both, type Ref } from "@/lib/finance/i18n";

export type PayItem = {
  id: number; staff: Ref; position: Both; base: string; allowance: string; extra: string; working_days: number | null; unpaid_days: string; absence_cut: string;
  deduction: string; advance_cut: string; gross: string; net: string; note: string;
};
export type Run = Approvable & { month: string; gross: string; net: string; staff_count: number; paid_from: Ref | null; paid_on: string | null; items: PayItem[] };
type Salary = { id: number; staff: Ref; position: Both; base: string; allowance: string; deduction: string };
type Advance = Approvable & { staff: Ref; amount: string; monthly: string; remaining: string; reason: string; paid_on: string | null };

function RunView({ id, onBack }: { id: number; onBack: () => void }) {
  const { t, pick, money, month, digits } = useLang();
  const { run, save, busy } = useAction();
  const { data } = useApi<Run>(`payroll/${id}`);
  const [edit, setEdit] = useState<PayItem | null>(null);
  const [pay, setPay] = useState(false);
  if (!data || data.id !== id) return <Loading />;
  const draft = data.status === "draft";
  return (
    <>
      <Button look="outline" icon={ArrowLeft} className="mb-4" onClick={onBack}>{t("payroll.backToAllMonths")}</Button>
      <PageHead title={`${t("payroll.salariesFor")} ${month(data.month)}`} sub={{
        draft: t("payroll.checkEachPersonIfAllIs"), submitted: t("payroll.theSchoolAdminHasToApprove"),
        approved: t("payroll.approvedYouCanPayTheStaff"), paid: t("payroll.paidYouCanPrintThePayslips"),
      }[data.status]}>
        {draft && <><Button look="outline" icon={RefreshCw} busy={busy} onClick={() => run(`payroll/${id}/refresh`, {}, "payroll.attendanceAndSalariesUpdated")}>{t("payroll.getAttendanceAgain")}</Button><Button icon={Send} busy={busy} onClick={() => run(`payroll/${id}/submit`, {}, "common.sentToTheSchoolAdmin")}>{t("common.sendForApproval")}</Button></>}
        {data.status === "approved" && <Button icon={Wallet} onClick={() => setPay(true)}>{t("payroll.paySalaries")}</Button>}
        {data.status === "paid" && <LinkButton icon={Printer} href={`/finance/print/payslips/${id}`} target="_blank">{t("payroll.printPayslips")}</LinkButton>}
      </PageHead>
      {data.status !== "rejected" && <Steps now={{ draft: 0, submitted: 1, approved: 2, paid: 3 }[data.status] ?? 0} items={[t("payroll.check"), t("payroll.getApproval"), t("payroll.pay"), t("payroll.payslips")]} />}
      {!draft && <div className="mb-6 w-fit"><ApprovalCell item={data} what={<b>{t("payroll.salariesFor")} {month(data.month)}: {money(data.net)}</b>} /></div>}
      <Card>
        <DataTable
          rows={data.items}
          columns={[
            { label: t("payroll.staff"), cell: (i) => <><b>{pick(i.staff)}</b><small className="block text-(--text-secondary)">{pick(i.position)}{i.note && ` · ${i.note}`}</small>{i.working_days === null && <small className="block font-semibold text-(--error)">{t("payroll.attendanceIsMissing")}</small>}</>, foot: t("common.total") },
            { label: t("common.salary"), end: true, cell: (i) => money(i.base) },
            { label: t("payroll.added"), end: true, cell: (i) => { const more = Number(i.allowance) + Number(i.extra); return more > 0 ? `+${money(more)}` : "—"; } },
            {
              label: t("payroll.takenOff"), end: true, cell: (i) => {
                const parts = ([
                  [i.absence_cut, t("payroll.daysAbsent", { unpaidDays: digits(Number(i.unpaid_days)) })], [i.deduction, t("payroll.deductions")], [i.advance_cut, t("payroll.advance")],
                ] as [string, string][]).filter(([v]) => Number(v) > 0);
                return parts.length ? <>−{money(parts.reduce((a, [v]) => a + Number(v), 0))}<small className="block text-(--text-secondary)">{parts.map(([, text]) => text).join(", ")}</small></> : "—";
              },
            },
            { label: t("payroll.receives"), end: true, cell: (i) => <b className="text-(length:--font-size-section)">{money(i.net)}</b>, foot: money(data.net) },
            ...(draft ? [{ label: "", end: true, cell: (i: PayItem) => <Button small look="outline" icon={Pencil} onClick={() => setEdit(i)}>{t("common.change")}</Button> }] : []),
          ]}
        />
      </Card>
      {edit && (
        <FormModal
          title={pick(edit.staff)} onClose={() => setEdit(null)} initial={{ extra: String(Number(edit.extra)), deduction: String(Number(edit.deduction)), advance_cut: String(Number(edit.advance_cut)), note: edit.note }}
          fields={[
            { name: "extra", label: "common.bonusOrExtraPay", type: "money", required: true }, { name: "deduction", label: "common.deductions", type: "money", required: true },
            { name: "advance_cut", label: "payroll.takeBackFromAdvance", type: "money", required: true }, { name: "note", label: "payroll.note" },
          ]}
          save={(v) => save(`payroll/${id}/items/${edit.id}`, v, "common.saved", "PATCH")}
        />
      )}
      {pay && <PayoutModal title={t("payroll.paySalaries")} path={`payroll/${id}/pay`} amount={data.net} reference={false} onClose={() => setPay(false)} />}
    </>
  );
}

export default function Payroll() {
  const { t, pick, money, month, n, date } = useLang();
  const { save } = useAction();
  const look = useLookups();
  const [tab, setTab] = useState<"runs" | "salaries" | "advances">("runs");
  const [open, setOpen] = useState<number | null>(null);
  const [modal, setModal] = useState<"run" | "advance" | null>(null);
  const [salary, setSalary] = useState<Partial<Salary> | null>(null);
  const [pay, setPay] = useState<Advance | null>(null);
  if (open) return <RunView id={open} onBack={() => setOpen(null)} />;
  return (
    <>
      <PageHead title={t("common.salaries")} sub={t("payroll.daysAbsentComeFromTheStaff")}>
        {tab === "runs" && <Button icon={Plus} onClick={() => setModal("run")}>{t("payroll.startAMonth")}</Button>}
        {tab === "salaries" && <Button icon={Plus} onClick={() => setSalary({})}>{t("payroll.addSalary")}</Button>}
        {tab === "advances" && <Button icon={Plus} onClick={() => setModal("advance")}>{t("payroll.newAdvance")}</Button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ key: "runs", label: t("payroll.eachMonth") }, { key: "salaries", label: t("common.salaryOfEachPerson") }, { key: "advances", label: t("payroll.salaryAdvances") }]} />
      <Card>
        {tab === "runs" && (
          <PagedTable<Run>
            path="payroll" onRow={(r) => setOpen(r.id)}
            columns={[
              { label: t("common.month"), cell: (r) => <><button type="button" className="font-bold underline-offset-4 hover:underline" onClick={() => setOpen(r.id)}>{month(r.month)}</button><small className="block text-(--text-secondary)">{t("payroll.staff2", { staffCount: n(r.staff_count) })}</small></> },
              { label: t("common.toPay"), end: true, cell: (r) => <b className="text-(length:--font-size-section)">{money(r.net)}</b> }, { label: t("common.status"), cell: (r) => <><ApprovalCell item={r} what={<b>{t("payroll.salariesFor")} {month(r.month)}: {money(r.net)}</b>} />{r.paid_on && <small className="block text-(--text-secondary)">{date(r.paid_on)}</small>}</> },
              { label: "", end: true, cell: (r) => <Button small look="outline" onClick={() => setOpen(r.id)}>{t("payroll.open")}</Button> },
            ]}
          />
        )}
        {tab === "salaries" && (
          <PagedTable<Salary>
            path="salaries"
            columns={[
              { label: t("payroll.staff"), cell: (s) => <><b>{pick(s.staff)}</b><small className="block text-(--text-secondary)">{pick(s.position)}</small></> },
              { label: t("common.salary"), end: true, cell: (s) => money(s.base) }, { label: t("common.allowance"), end: true, cell: (s) => money(s.allowance) },
              { label: t("payroll.monthlyDeduction"), end: true, cell: (s) => money(s.deduction) },
              { label: "", end: true, cell: (s) => <Button small look="outline" icon={Pencil} onClick={() => setSalary(s)}>{t("common.change")}</Button> },
            ]}
          />
        )}
        {tab === "advances" && (
          <PagedTable<Advance>
            path="advances"
            columns={[
              { label: t("payroll.staff"), cell: (a) => <><b>{pick(a.staff)}</b><small className="block text-(--text-secondary)">{a.reason}</small></> },
              { label: t("common.amount"), end: true, cell: (a) => money(a.amount) }, { label: t("payroll.eachMonth2"), end: true, cell: (a) => money(a.monthly) },
              { label: t("payroll.stillOwed"), end: true, cell: (a) => a.status === "paid" && <b>{money(a.remaining)}</b> },
              { label: t("common.status"), cell: (a) => <ApprovalCell item={a} what={<><b>{pick(a.staff)}: {money(a.amount)}</b><br />{a.reason}</>} label={a.status === "paid" ? "payroll.given" : undefined} /> },
              { label: "", end: true, cell: (a) => a.status === "approved" && <Button small icon={Wallet} onClick={() => setPay(a)}>{t("payroll.pay2")}</Button> },
            ]}
          />
        )}
      </Card>
      {pay && <PayoutModal title={pick(pay.staff)} path={`advances/${pay.id}/pay`} amount={pay.amount} reference={false} onClose={() => setPay(null)} />}
      {modal === "run" && (
        <FormModal title={t("payroll.whichMonth")} initial={{ month: today().slice(0, 7) }} submit={"payroll.workOutSalaries"} onClose={() => setModal(null)}
          fields={[{ name: "month", label: "common.month", type: "month", required: true, max: today().slice(0, 7), full: true }]}
          save={async (v) => { const made = await save<Run>("payroll", { month: `${v.month}-01` }); setOpen(made.id); }} />
      )}
      {modal === "advance" && (
        <FormModal title={t("payroll.newAdvance")} submit={"common.sendForApproval"} onClose={() => setModal(null)}
          fields={[
            { name: "staff", label: "payroll.staff", type: "select", required: true, full: true, options: refs(look.staff, pick) }, { name: "amount", label: "common.amountKs", type: "money", required: true },
            { name: "monthly", label: "payroll.takeBackEachMonth", type: "money", required: true }, { name: "reason", label: "common.reason", type: "textarea", required: true },
          ]}
          save={(v) => save("advances", v, "common.sentForApproval")} />
      )}
      {salary && (
        <FormModal
          title={salary.staff ? pick(salary.staff) : t("payroll.addSalary")} onClose={() => setSalary(null)}
          initial={{ base: String(Number(salary.base ?? 0) || ""), allowance: String(Number(salary.allowance ?? 0)), deduction: String(Number(salary.deduction ?? 0)) }}
          fields={[
            { name: "staff", label: "payroll.staff", type: "select", required: true, full: true, options: refs(look.staff, pick), show: () => !salary.id },
            { name: "base", label: "payroll.monthlySalary", type: "money", required: true }, { name: "allowance", label: "common.allowance", type: "money", required: true },
            { name: "deduction", label: "payroll.monthlyDeduction2", type: "money", required: true, full: true, hint: t("payroll.forExampleSocialSecurityOrTax") },
          ]}
          save={(v) => save(salary.id ? `salaries/${salary.id}` : "salaries", v, "common.saved", salary.id ? "PATCH" : "POST")}
        />
      )}
    </>
  );
}
