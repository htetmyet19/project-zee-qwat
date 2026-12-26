"use client";
import { ArrowLeft, Pencil, Plus, Printer, RefreshCw, Send, Wallet } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { PayoutModal } from "@/components/finance/PayoutModal";
import { Button, Card, DataTable, FormModal, LinkButton, Loading, PagedTable, PageHead, refs, Steps, Tabs } from "@/components/ui";
import { useAction, useApi, useLookups } from "@/lib/api";
import { today, useLang, type Both, type Ref } from "@/lib/i18n";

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
      <Button look="outline" icon={ArrowLeft} className="mb-4" onClick={onBack}>{t("Back to all months", "လအားလုံးသို့ ပြန်ရန်")}</Button>
      <PageHead title={`${t("Salaries for", "ဝန်ထမ်းလစာ -")} ${month(data.month)}`} sub={{
        draft: t("Check each person. If all is correct, send it to the school admin.", "တစ်ဦးချင်း စစ်ပါ။ မှန်ရင် ကျောင်းအုပ်ထံ ပို့ပါ။"), submitted: t("The school admin has to approve this before it can be paid.", "မပေးမီ ကျောင်းအုပ်က ခွင့်ပြုရပါမည်။"),
        approved: t("Approved. You can pay the staff now.", "ခွင့်ပြုပြီးပါပြီ။ လစာ ပေးနိုင်ပါပြီ။"), paid: t("Paid. You can print the payslips.", "ပေးပြီးပါပြီ။ လစာဖြတ်ပိုင်း ပုံနှိပ်နိုင်ပါတယ်။"),
      }[data.status]}>
        {draft && <><Button look="outline" icon={RefreshCw} busy={busy} onClick={() => run(`payroll/${id}/refresh`, {}, ["Attendance and salaries updated", "တက်ရောက်မှုနှင့် လစာ ပြန်ယူပြီးပါပြီ"])}>{t("Get attendance again", "တက်ရောက်မှု ပြန်ယူရန်")}</Button><Button icon={Send} busy={busy} onClick={() => run(`payroll/${id}/submit`, {}, ["Sent to the school admin", "ကျောင်းအုပ်ထံ ပို့ပြီးပါပြီ"])}>{t("Send for approval", "ခွင့်ပြုချက်တောင်းရန်")}</Button></>}
        {data.status === "approved" && <Button icon={Wallet} onClick={() => setPay(true)}>{t("Pay salaries", "လစာထုတ်ပေးရန်")}</Button>}
        {data.status === "paid" && <LinkButton icon={Printer} href={`/print/payslips/${id}`} target="_blank">{t("Print payslips", "လစာဖြတ်ပိုင်း ပုံနှိပ်ရန်")}</LinkButton>}
      </PageHead>
      {data.status !== "rejected" && <Steps now={{ draft: 0, submitted: 1, approved: 2, paid: 3 }[data.status] ?? 0} items={[t("Check", "စစ်ပါ"), t("Get approval", "ခွင့်ပြုချက်ယူ"), t("Pay", "ပေးပါ"), t("Payslips", "လစာဖြတ်ပိုင်း")]} />}
      {!draft && <div className="mb-5 w-fit"><ApprovalCell item={data} what={<b>{t("Salaries for", "ဝန်ထမ်းလစာ -")} {month(data.month)}: {money(data.net)}</b>} /></div>}
      <Card>
        <DataTable
          rows={data.items}
          columns={[
            { label: t("Staff", "ဝန်ထမ်း"), cell: (i) => <><b>{pick(i.staff)}</b><small className="block text-muted">{pick(i.position)}{i.note && ` · ${i.note}`}</small>{i.working_days === null && <small className="block font-semibold text-error">{t("Attendance is missing", "တက်ရောက်မှုစာရင်း မရှိပါ")}</small>}</>, foot: t("Total", "စုစုပေါင်း") },
            { label: t("Salary", "လစာ"), end: true, cell: (i) => money(i.base) },
            { label: t("Added", "ထပ်ပေါင်း"), end: true, cell: (i) => { const more = Number(i.allowance) + Number(i.extra); return more > 0 ? `+${money(more)}` : "—"; } },
            {
              label: t("Taken off", "နုတ်ငွေ"), end: true, cell: (i) => {
                const parts = ([
                  [i.absence_cut, t(`${Number(i.unpaid_days)} ${Number(i.unpaid_days) === 1 ? "day" : "days"} absent`, `ခွင့် ${digits(Number(i.unpaid_days))} ရက်`)], [i.deduction, t("deductions", "ဖြတ်တောက်ငွေ")], [i.advance_cut, t("advance", "ကြိုတင်လစာ")],
                ] as [string, string][]).filter(([v]) => Number(v) > 0);
                return parts.length ? <>−{money(parts.reduce((a, [v]) => a + Number(v), 0))}<small className="block text-muted">{parts.map(([, text]) => text).join(", ")}</small></> : "—";
              },
            },
            { label: t("Receives", "လက်ခံရမည်"), end: true, cell: (i) => <b className="text-lg">{money(i.net)}</b>, foot: money(data.net) },
            ...(draft ? [{ label: "", end: true, cell: (i: PayItem) => <Button small look="outline" icon={Pencil} onClick={() => setEdit(i)}>{t("Change", "ပြင်ရန်")}</Button> }] : []),
          ]}
        />
      </Card>
      {edit && (
        <FormModal
          title={pick(edit.staff)} onClose={() => setEdit(null)} initial={{ extra: String(Number(edit.extra)), deduction: String(Number(edit.deduction)), advance_cut: String(Number(edit.advance_cut)), note: edit.note }}
          fields={[
            { name: "extra", label: ["Bonus or extra pay", "ဆုကြေး/အပိုကြေး"], type: "money", required: true }, { name: "deduction", label: ["Deductions", "ဖြတ်တောက်ငွေ"], type: "money", required: true },
            { name: "advance_cut", label: ["Take back from advance", "ကြိုတင်လစာမှ ပြန်ဖြတ်"], type: "money", required: true }, { name: "note", label: ["Note", "မှတ်ချက်"] },
          ]}
          save={(v) => save(`payroll/${id}/items/${edit.id}`, v, ["Saved", "သိမ်းပြီးပါပြီ"], "PATCH")}
        />
      )}
      {pay && <PayoutModal title={t("Pay salaries", "လစာထုတ်ပေးရန်")} path={`payroll/${id}/pay`} amount={data.net} reference={false} onClose={() => setPay(false)} />}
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
      <PageHead title={t("Salaries", "ဝန်ထမ်းလစာ")} sub={t("Days absent come from the staff attendance by themselves.", "ခွင့်ရက်များကို ဝန်ထမ်းတက်ရောက်မှုစာရင်းမှ အလိုအလျောက် ယူပါသည်။")}>
        {tab === "runs" && <Button icon={Plus} onClick={() => setModal("run")}>{t("Start a month", "လစာ စတင်တွက်ရန်")}</Button>}
        {tab === "salaries" && <Button icon={Plus} onClick={() => setSalary({})}>{t("Add salary", "လစာထည့်ရန်")}</Button>}
        {tab === "advances" && <Button icon={Plus} onClick={() => setModal("advance")}>{t("New advance", "ကြိုတင်လစာ တောင်းရန်")}</Button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ key: "runs", label: t("Each month", "လအလိုက်") }, { key: "salaries", label: t("Salary of each person", "တစ်ဦးချင်း လစာနှုန်း") }, { key: "advances", label: t("Salary advances", "ကြိုတင်လစာ") }]} />
      <Card>
        {tab === "runs" && (
          <PagedTable<Run>
            path="payroll" onRow={(r) => setOpen(r.id)}
            columns={[
              { label: t("Month", "လ"), cell: (r) => <><button type="button" className="font-bold underline-offset-4 hover:underline" onClick={() => setOpen(r.id)}>{month(r.month)}</button><small className="block text-muted">{t(`${r.staff_count} staff`, `ဝန်ထမ်း ${n(r.staff_count)} ဦး`)}</small></> },
              { label: t("To pay", "ပေးရန်"), end: true, cell: (r) => <b className="text-lg">{money(r.net)}</b> }, { label: t("Status", "အခြေအနေ"), cell: (r) => <><ApprovalCell item={r} what={<b>{t("Salaries for", "ဝန်ထမ်းလစာ -")} {month(r.month)}: {money(r.net)}</b>} />{r.paid_on && <small className="block text-muted">{date(r.paid_on)}</small>}</> },
              { label: "", end: true, cell: (r) => <Button small look="outline" onClick={() => setOpen(r.id)}>{t("Open", "ဖွင့်ရန်")}</Button> },
            ]}
          />
        )}
        {tab === "salaries" && (
          <PagedTable<Salary>
            path="salaries"
            columns={[
              { label: t("Staff", "ဝန်ထမ်း"), cell: (s) => <><b>{pick(s.staff)}</b><small className="block text-muted">{pick(s.position)}</small></> },
              { label: t("Salary", "လစာ"), end: true, cell: (s) => money(s.base) }, { label: t("Allowance", "ထောက်ပံ့ကြေး"), end: true, cell: (s) => money(s.allowance) },
              { label: t("Monthly deduction", "လစဉ်ဖြတ်တောက်"), end: true, cell: (s) => money(s.deduction) },
              { label: "", end: true, cell: (s) => <Button small look="outline" icon={Pencil} onClick={() => setSalary(s)}>{t("Change", "ပြင်ရန်")}</Button> },
            ]}
          />
        )}
        {tab === "advances" && (
          <PagedTable<Advance>
            path="advances"
            columns={[
              { label: t("Staff", "ဝန်ထမ်း"), cell: (a) => <><b>{pick(a.staff)}</b><small className="block text-muted">{a.reason}</small></> },
              { label: t("Amount", "ပမာဏ"), end: true, cell: (a) => money(a.amount) }, { label: t("Each month", "လစဉ်ဖြတ်"), end: true, cell: (a) => money(a.monthly) },
              { label: t("Still owed", "ကျန်ငွေ"), end: true, cell: (a) => a.status === "paid" && <b>{money(a.remaining)}</b> },
              { label: t("Status", "အခြေအနေ"), cell: (a) => <ApprovalCell item={a} what={<><b>{pick(a.staff)}: {money(a.amount)}</b><br />{a.reason}</>} label={a.status === "paid" ? ["Given", "ထုတ်ပေးပြီး"] : undefined} /> },
              { label: "", end: true, cell: (a) => a.status === "approved" && <Button small icon={Wallet} onClick={() => setPay(a)}>{t("Pay", "ထုတ်ပေး")}</Button> },
            ]}
          />
        )}
      </Card>
      {pay && <PayoutModal title={pick(pay.staff)} path={`advances/${pay.id}/pay`} amount={pay.amount} reference={false} onClose={() => setPay(null)} />}
      {modal === "run" && (
        <FormModal title={t("Which month?", "ဘယ်လအတွက်လဲ")} initial={{ month: today().slice(0, 7) }} submit={["Work out salaries", "လစာ တွက်ရန်"]} onClose={() => setModal(null)}
          fields={[{ name: "month", label: ["Month", "လ"], type: "month", required: true, max: today().slice(0, 7), full: true }]}
          save={async (v) => { const made = await save<Run>("payroll", { month: `${v.month}-01` }); setOpen(made.id); }} />
      )}
      {modal === "advance" && (
        <FormModal title={t("New advance", "ကြိုတင်လစာ တောင်းရန်")} submit={["Send for approval", "ခွင့်ပြုချက်တောင်းရန်"]} onClose={() => setModal(null)}
          fields={[
            { name: "staff", label: ["Staff", "ဝန်ထမ်း"], type: "select", required: true, full: true, options: refs(look.staff, pick) }, { name: "amount", label: ["Amount (Ks)", "ပမာဏ (ကျပ်)"], type: "money", required: true },
            { name: "monthly", label: ["Take back each month", "လစဉ်ပြန်ဖြတ်ငွေ"], type: "money", required: true }, { name: "reason", label: ["Reason", "အကြောင်းရင်း"], type: "textarea", required: true },
          ]}
          save={(v) => save("advances", v, ["Sent for approval", "ခွင့်ပြုချက် တောင်းပြီးပါပြီ"])} />
      )}
      {salary && (
        <FormModal
          title={salary.staff ? pick(salary.staff) : t("Add salary", "လစာထည့်ရန်")} onClose={() => setSalary(null)}
          initial={{ base: String(Number(salary.base ?? 0) || ""), allowance: String(Number(salary.allowance ?? 0)), deduction: String(Number(salary.deduction ?? 0)) }}
          fields={[
            { name: "staff", label: ["Staff", "ဝန်ထမ်း"], type: "select", required: true, full: true, options: refs(look.staff, pick), show: () => !salary.id },
            { name: "base", label: ["Monthly salary", "လစဉ်လစာ"], type: "money", required: true }, { name: "allowance", label: ["Allowance", "ထောက်ပံ့ကြေး"], type: "money", required: true },
            { name: "deduction", label: ["Monthly deduction", "လစဉ်ဖြတ်တောက်ငွေ"], type: "money", required: true, full: true, hint: t("For example social security or tax. Confirm the rule with your accountant.", "ဥပမာ လူမှုဖူလုံရေး၊ အခွန်။ စည်းမျဉ်းကို စာရင်းကိုင်နှင့် အတည်ပြုပါ။") },
          ]}
          save={(v) => save(salary.id ? `salaries/${salary.id}` : "salaries", v, ["Saved", "သိမ်းပြီးပါပြီ"], salary.id ? "PATCH" : "POST")}
        />
      )}
    </>
  );
}
