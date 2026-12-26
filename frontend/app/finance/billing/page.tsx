"use client";
import { Bus, Plus, Send } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { InvoiceModal, type Invoice } from "@/components/finance/InvoiceModal";
import { Button, Card, DataTable, ErrorNote, FormInput, FormModal, Loading, Modal, MoreMenu, PagedTable, PageHead, refs, SearchBar, StatusBadge, Tabs, type Student } from "@/components/ui";
import { useAction, useApi, useLookups, type Page } from "@/lib/api";
import { latin, today, useLang, type Both, type Ref } from "@/lib/i18n";
import { OFFICE, useUser } from "@/lib/session";

type Structure = { id: number; grade: Ref; branch: Ref | null; academic_year: Ref; installments: { id: number; order: number; due_date: string }[] };
type Preview = { due_date: string; rows: { student: Ref; charges?: string; discount?: string; total?: string; skip?: Both; number?: string }[] };

function BillModal({ onClose }: { onClose: () => void }) {
  const { t, pick, n, money, date } = useLang();
  const { save, busy } = useAction();
  const structures = useApi<Page<Structure>>("fee-structures", { status: "published", page_size: 200 }).data?.results;
  const [structure, setStructure] = useState("");
  const [installment, setInstallment] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const chosen = structures?.find((s) => s.id === Number(structure));
  const ready = preview?.rows.filter((r) => !r.skip) ?? [];
  async function go(isPreview: boolean) {
    setError(null);
    try {
      const body = { installment: Number(installment), date: today(), preview: isPreview };
      const result = await save<Preview>("invoices/bill", body, isPreview ? undefined : [`${ready.length} bills were sent`, `ငွေတောင်းခံလွှာ ${n(ready.length)} စောင် ပို့ပြီးပါပြီ`]);
      if (isPreview) setPreview(result);
      else onClose();
    } catch (e) { setError(e); }
  }
  return (
    <Modal
      wide={!!preview} title={preview ? t("Step 2: Check and send", "အဆင့် ၂ - စစ်ပြီး ပို့ပါ") : t("Step 1: Choose the grade", "အဆင့် ၁ - အတန်းရွေးပါ")} onClose={onClose}
      footer={preview
        ? <><Button look="outline" onClick={() => setPreview(null)}>{t("Back", "နောက်သို့")}</Button><Button busy={busy} disabled={!ready.length} onClick={() => go(false)}>{t(`Send ${ready.length} bills`, `ငွေတောင်းခံလွှာ ${n(ready.length)} စောင် ပို့မည်`)}</Button></>
        : <Button busy={busy} disabled={!installment} onClick={() => go(true)}>{t("Next: check the list", "ရှေ့သို့ - စာရင်းစစ်ရန်")}</Button>}
    >
      {!structures ? <Loading /> : !preview ? (
        <>
          <FormInput required type="select" label={t("Grade", "အတန်း")} value={structure} onChange={((v: string) => { setStructure(v); setInstallment(""); }) as never} options={structures.map((s) => ({ value: s.id, label: [pick(s.grade), pick(s.academic_year), pick(s.branch)].filter(Boolean).join(" · ") }))} />
          <FormInput required type="select" label={t("Which payment", "ဘယ်အရစ်လဲ")} value={installment} onChange={setInstallment as never} options={(chosen?.installments ?? []).map((i) => ({ value: i.id, label: t(`Payment ${i.order}, pay by ${date(i.due_date)}`, `အရစ် ${n(i.order)}၊ ${date(i.due_date)} နောက်ဆုံး`) }))} />
          {!structures.length && <p className="text-muted">{t("First start using an approved fee price, on the Fee prices page.", "ခွင့်ပြုပြီး ကြေးနှုန်းကို အရင်ထုတ်ပြန်ပါ။")}</p>}
        </>
      ) : (
        <>
          <p>{t("Families must pay by", "မိဘများ ပေးရမည့် နောက်ဆုံးရက်")}: <b>{date(preview.due_date)}</b></p>
          <DataTable
            rows={preview.rows} keyOf={(r) => r.student.id} empty={t("No students in this grade", "ဒီအတန်းမှာ ကျောင်းသား မရှိပါ")}
            columns={[
              { label: t("Student", "ကျောင်းသား"), cell: (r) => <><b>{pick(r.student)}</b><small className="block text-muted">{r.student.code}</small></> },
              { label: t("Fees", "ကြေး"), end: true, cell: (r) => r.charges !== undefined && money(r.charges) },
              { label: t("Discount", "လျှော့ငွေ"), end: true, cell: (r) => Number(r.discount ?? 0) > 0 && `−${money(r.discount!)}` },
              { label: t("To pay", "ပေးရန်"), end: true, cell: (r) => r.skip ? <span className="text-muted">{pick(r.skip)}</span> : <b>{money(r.total!)}</b>, foot: money(ready.reduce((a, r) => a + Number(r.total), 0)) },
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
    <Modal title={t("Hostel, school bus and other choices", "အဆောင်၊ ကျောင်းကားနှင့် အခြားရွေးချယ်မှုများ")} onClose={onClose} footer={<Button onClick={onClose}>{t("Done", "ပြီးပါပြီ")}</Button>}>
      <p className="text-muted">{t("Tick what this student uses. It is added to the next bill.", "ဒီကျောင်းသား အသုံးပြုတာကို အမှန်ခြစ်ပါ။ နောက်ငွေတောင်းခံလွှာတွင် ပါလာပါမည်။")}</p>
      <FormInput type="student" label={t("Student", "ကျောင်းသား")} value={student} onChange={setStudent as never} />
      {student && data?.id === student.id && look.fee_categories.filter((c) => c.optional).map((c) => (
        <FormInput
          key={c.id} type="check" label={pick(c)} value={data.options.includes(c.id)}
          onChange={((on: boolean) => run(`students/${student.id}/options`, { categories: on ? [...data.options, c.id] : data.options.filter((i) => i !== c.id) }, ["Saved. It applies from the next bill.", "သိမ်းပြီးပါပြီ။ နောက်ငွေတောင်းခံလွှာမှ စတင်ပါမည်။"])) as never}
        />
      ))}
    </Modal>
  );
}

function Bills() {
  const { t, pick, money, date } = useLang();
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
      <PageHead title={t("Bills", "ငွေတောင်းခံလွှာများ")} sub={t("What each family was asked to pay. Press a bill to see or print it.", "မိဘတစ်ဦးချင်းထံ တောင်းခံထားသောငွေ။ ကြည့်ရန်/ပုံနှိပ်ရန် နှိပ်ပါ။")}>
        <MoreMenu items={[
          { label: t("Charge one student", "ကျောင်းသားတစ်ဦးကို တောင်းခံရန်"), icon: Plus, onClick: () => setModal("charge"), show: can(OFFICE) },
          { label: t("Hostel, bus and other choices", "အဆောင်၊ ကျောင်းကား ရွေးချယ်မှု"), icon: Bus, onClick: () => setModal("options"), show: can(OFFICE) },
        ]} />
        {can(OFFICE) && <Button icon={Send} onClick={() => setModal("bill")}>{t("Send bills to a grade", "အတန်းလိုက် ပို့ရန်")}</Button>}
      </PageHead>
      <Tabs value={state} onChange={setState} items={[{ key: "", label: t("All", "အားလုံး") }, { key: "overdue", label: t("Late", "ရက်လွန်") }, { key: "open", label: t("Not due yet", "ရက်မစေ့သေး") }, { key: "paid", label: t("Paid", "ပေးပြီး") }]} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-line p-4 sm:px-6">
          <SearchBar label={t("Student name or bill number", "ကျောင်းသားအမည် သို့မဟုတ် အမှတ်")} value={q} onChange={setQ} />
          <select aria-label={t("Grade", "အတန်း")} className="field w-auto" value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">{t("Every grade", "အတန်းအားလုံး")}</option>{look.grades.map((g) => <option key={g.id} value={g.id}>{pick(g)}</option>)}
          </select>
        </div>
        <PagedTable<Invoice>
          path="invoices" params={{ q: latin(q), state, student__grade: grade }} onRow={(i) => setOpen(i.id)}
          columns={[
            { label: t("Student", "ကျောင်းသား"), cell: (i) => <><button type="button" className="text-start font-bold underline-offset-4 hover:underline" onClick={() => setOpen(i.id)}>{t(i.student.name_en, i.student.name_my)}</button><small className="block text-muted">{pick(i.student.grade)} · {i.number}</small></> },
            { label: t("Pay by", "နောက်ဆုံးရက်"), cell: (i) => date(i.due_date) },
            { label: t("Bill", "တောင်းခံငွေ"), end: true, cell: (i) => money(i.total) },
            { label: t("Still to pay", "ပေးရန်ကျန်"), end: true, cell: (i) => Number(i.balance) > 0 ? <b className="text-lg">{money(i.balance)}</b> : "—" },
            { label: t("Status", "အခြေအနေ"), cell: (i) => <StatusBadge status={i.state} /> },
          ]}
        />
      </Card>
      {modal === "options" && <OptionalFees onClose={() => setModal(null)} />}
      {open && <InvoiceModal id={open} onClose={() => setOpen(null)} />}
      {modal === "bill" && <BillModal onClose={() => setModal(null)} />}
      {modal === "charge" && (
        <FormModal
          title={t("Charge one student", "ကျောင်းသားတစ်ဦးကို တောင်းခံရန်")} initial={{ date: today() }} submit={["Send bill", "ငွေတောင်းခံလွှာ ပို့မည်"]} onClose={() => setModal(null)}
          fields={[
            { name: "student", label: ["Student", "ကျောင်းသား"], type: "student", required: true },
            { name: "category", label: ["Fee type", "ကြေးအမျိုးအစား"], type: "select", required: true, options: refs(look.fee_categories, pick) },
            { name: "amount", label: ["Amount (Ks)", "ပမာဏ (ကျပ်)"], type: "money", required: true },
            { name: "date", label: ["Bill date", "တောင်းခံသည့်ရက်"], type: "date", required: true, max: today(), more: true },
            { name: "due_date", label: ["Pay by", "နောက်ဆုံးရက်"], type: "date", required: true, min: today() },
            { name: "text", label: ["What it is for", "ဘာအတွက်လဲ"], full: true },
          ]}
          save={(v) => save("invoices/charge", { ...v, student: v.student.id }, ["Bill sent", "ငွေတောင်းခံလွှာ ထုတ်ပြီးပါပြီ"])}
        />
      )}
    </>
  );
}

export default function BillingPage() {
  return <Suspense><Bills /></Suspense>;
}
