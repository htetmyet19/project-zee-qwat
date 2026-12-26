"use client";
import { Bus, Plus, Send } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { InvoiceModal, type Invoice } from "@/components/finance/InvoiceModal";
import { Button, Card, DataTable, ErrorNote, FormInput, FormModal, Loading, Modal, MoreMenu, PagedTable, PageHead, refs, SearchBar, StatusBadge, Tabs, type Student } from "@/components/finance/ui";
import { useAction, useApi, useLookups, type Page } from "@/lib/finance/api";
import { latin, today, useLang, type Both, type Ref } from "@/lib/finance/i18n";
import { OFFICE } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

type Structure = { id: number; grade: Ref; branch: Ref | null; academic_year: Ref; installments: { id: number; order: number; due_date: string }[] };
type Preview = { due_date: string; rows: { student: Ref; charges?: string; discount?: string; total?: string; skip?: Both; number?: string }[] };

function BillModal({ onClose }: { onClose: () => void }) {
  const { t, pick, n, money, date } = useLang();
  const { save, busy } = useAction();
  const structures = useApi<Page<Structure>>("fee-structures", { status: "published", page_size: 200 }).data?.results;
  const [structure, setStructure] = useState("");
  const [installment, setInstallment] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const chosen = structures?.find((s) => s.id === Number(structure));
  const ready = preview?.rows.filter((r) => !r.skip) ?? [];
  async function go(isPreview: boolean) {
    setError(null);
    setAsked(true);
    if (!installment) return;
    try {
      const body = { installment: Number(installment), date: today(), preview: isPreview };
      const result = await save<Preview>("invoices/bill", body, isPreview ? undefined : ["billing.billsWereSent", { ready: n(ready.length) }]);
      if (isPreview) setPreview(result);
      else onClose();
    } catch (e) { setError(e); }
  }
  return (
    <Modal
      wide={!!preview} title={preview ? t("billing.step2CheckAndSend") : t("billing.step1ChooseTheGrade")} onClose={onClose}
      footer={preview
        ? <><Button look="outline" onClick={() => setPreview(null)}>{t("billing.back")}</Button><Button busy={busy} disabled={!ready.length} onClick={() => go(false)}>{t("billing.sendBills", { ready: n(ready.length) })}</Button></>
        : <Button busy={busy} onClick={() => go(true)}>{t("billing.nextCheckTheList")}</Button>}
    >
      {!structures ? <Loading /> : !preview ? (
        <>
          <FormInput required type="select" error={asked && !structure ? "ui.fillInThisField" : undefined} label={t("common.grade")} value={structure} onChange={((v: string) => { setStructure(v); setInstallment(""); }) as never} options={structures.map((s) => ({ value: s.id, label: [pick(s.grade), pick(s.academic_year), pick(s.branch)].filter(Boolean).join(" · ") }))} />
          <FormInput required type="select" error={asked && !!structure && !installment ? "ui.fillInThisField" : undefined} label={t("billing.whichPayment")} value={installment} onChange={setInstallment as never} options={(chosen?.installments ?? []).map((i) => ({ value: i.id, label: t("billing.paymentPayBy", { dueDateDate: date(i.due_date), order: n(i.order) }) }))} />
          {!structures.length && <p className="text-(--text-secondary)">{t("billing.firstStartUsingAnApprovedFee")}</p>}
        </>
      ) : (
        <>
          <p>{t("billing.familiesMustPayBy")}: <b>{date(preview.due_date)}</b></p>
          <DataTable
            rows={preview.rows} keyOf={(r) => r.student.id} empty={t("billing.noStudentsInThisGrade")}
            columns={[
              { label: t("common.student"), cell: (r) => <><b>{pick(r.student)}</b><small className="block text-(--text-secondary)">{r.student.code}</small></> },
              { label: t("billing.fees"), end: true, cell: (r) => r.charges !== undefined && money(r.charges) },
              { label: t("common.discount"), end: true, cell: (r) => Number(r.discount ?? 0) > 0 && `−${money(r.discount!)}` },
              { label: t("common.toPay"), end: true, cell: (r) => r.skip ? <span className="text-(--text-secondary)">{pick(r.skip)}</span> : <b>{money(r.total!)}</b>, foot: money(ready.reduce((a, r) => a + Number(r.total), 0)) },
            ]}
          />
        </>
      )}
      <ErrorNote error={error} />
    </Modal>
  );
}

function OptionalFees({ onClose }: { onClose: () => void }) {
  const { t, pick } = useLang();
  const { run } = useAction();
  const look = useLookups();
  const [student, setStudent] = useState<Ref | null>(null);
  const { data } = useApi<Student & { options: number[] }>(student ? `students/${student.id}/account` : null);
  return (
    <Modal title={t("billing.hostelSchoolBusAndOtherChoices")} onClose={onClose} footer={<Button onClick={onClose}>{t("common.done")}</Button>}>
      <p className="text-(--text-secondary)">{t("billing.tickWhatThisStudentUsesIt")}</p>
      <FormInput type="student" label={t("common.student")} value={student} onChange={setStudent as never} />
      {student && data?.id === student.id && look.fee_categories.filter((c) => c.optional).map((c) => (
        <FormInput
          key={c.id} type="check" label={pick(c)} value={data.options.includes(c.id)}
          onChange={((on: boolean) => run(`students/${student.id}/options`, { categories: on ? [...data.options, c.id] : data.options.filter((i) => i !== c.id) }, "billing.savedItAppliesFromTheNext")) as never}
        />
      ))}
    </Modal>
  );
}

function Bills() {
  const { t, pick, money, date, both } = useLang();
  const { can } = useUser();
  const { save } = useAction();
  const look = useLookups();
  const wanted = useSearchParams().get("do") === "bill" && can(OFFICE);
  const [open, setOpen] = useState<number | null>(null);
  const [modal, setModal] = useState<"bill" | "charge" | "options" | null>(wanted ? "bill" : null);
  const [q, setQ] = useState("");
  const [state, setState] = useState<"" | "overdue" | "open" | "paid">("");
  const [grade, setGrade] = useState("");
  return (
    <>
      <PageHead title={t("common.bills")} sub={t("billing.whatEachFamilyWasAskedTo")}>
        <MoreMenu items={[
          { label: t("billing.chargeOneStudent"), icon: Plus, onClick: () => setModal("charge"), show: can(OFFICE) },
          { label: t("billing.hostelBusAndOtherChoices"), icon: Bus, onClick: () => setModal("options"), show: can(OFFICE) },
        ]} />
        {can(OFFICE) && <Button icon={Send} onClick={() => setModal("bill")}>{t("billing.sendBillsToAGrade")}</Button>}
      </PageHead>
      <Tabs value={state} onChange={setState} items={[{ key: "", label: t("common.all") }, { key: "overdue", label: t("billing.late") }, { key: "open", label: t("billing.notDueYet") }, { key: "paid", label: t("common.paid") }]} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-(--border) p-4 sm:px-6">
          <SearchBar label={t("billing.studentNameOrBillNumber")} value={q} onChange={setQ} />
          <select aria-label={t("common.grade")} className="field w-auto" value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">{t("common.everyGrade")}</option>{look.grades.map((g) => <option key={g.id} value={g.id}>{pick(g)}</option>)}
          </select>
        </div>
        <PagedTable<Invoice>
          path="invoices" params={{ q: latin(q), state, student__grade: grade }} onRow={(i) => setOpen(i.id)}
          columns={[
            { label: t("common.student"), cell: (i) => <><button type="button" className="text-start font-bold underline-offset-4 hover:underline" onClick={() => setOpen(i.id)}>{both(i.student.name_en, i.student.name_my)}</button><small className="block text-(--text-secondary)">{pick(i.student.grade)} · {i.number}</small></> },
            { label: t("common.payBy"), cell: (i) => date(i.due_date) },
            { label: t("billing.bill"), end: true, cell: (i) => money(i.total) },
            { label: t("common.stillToPay"), end: true, cell: (i) => Number(i.balance) > 0 ? <b className="text-(length:--font-size-section)">{money(i.balance)}</b> : "—" },
            { label: t("common.status"), cell: (i) => <StatusBadge status={i.state} /> },
          ]}
        />
      </Card>
      {modal === "options" && <OptionalFees onClose={() => setModal(null)} />}
      {open && <InvoiceModal id={open} onClose={() => setOpen(null)} />}
      {modal === "bill" && <BillModal onClose={() => setModal(null)} />}
      {modal === "charge" && (
        <FormModal
          title={t("billing.chargeOneStudent")} initial={{ date: today() }} submit={"billing.sendBill"} onClose={() => setModal(null)}
          fields={[
            { name: "student", label: "common.student", type: "student", required: true },
            { name: "category", label: "common.feeType", type: "select", required: true, options: refs(look.fee_categories, pick) },
            { name: "amount", label: "common.amountKs", type: "money", required: true },
            { name: "date", label: "common.billDate", type: "date", required: true, max: today(), more: true },
            { name: "due_date", label: "common.payBy", type: "date", required: true, min: today() },
            { name: "text", label: "billing.whatItIsFor", full: true },
          ]}
          save={(v) => save("invoices/charge", { ...v, student: v.student.id }, "billing.billSent")}
        />
      )}
    </>
  );
}

export default function BillingPage() {
  return <Suspense><Bills /></Suspense>;
}
