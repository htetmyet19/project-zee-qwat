"use client";
import { Check, Paperclip, Printer, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { accountOptions } from "@/components/finance/accounts";
import type { Invoice } from "@/components/finance/InvoiceModal";
import { Button, Card, ErrorNote, FormInput, FormModal, LinkButton, Loading, NumberInput, PagedTable, PageHead, SearchBar, StatusBadge, studentRef, Tabs, type Student } from "@/components/ui";
import { ApiError, useAction, useApi, useLookups, type Page } from "@/lib/api";
import { latin, today, useLang, type Ref } from "@/lib/i18n";

export type Payment = {
  id: number; number: string; student: Student; account: Ref; account_kind: string; date: string; amount: string; reference: string; evidence: boolean;
  status: string; unallocated: string; refunded: string; note: string; created_by: Ref; verified_by: Ref | null; can_verify: boolean;
  allocations: { invoice: number; number: string; amount: string; balance: string }[];
};

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  const { n } = useLang();
  return (
    <section className="rounded-card border border-line bg-surface p-5 sm:p-6">
      <h2 className="mb-4 flex items-center gap-3 text-xl font-bold"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-lg text-on-brand">{n(number)}</span>{title}</h2>
      {children}
    </section>
  );
}

function TakePayment({ initial }: { initial: Ref | null }) {
  const { t, n, pick, money, date } = useLang();
  const { save, busy } = useAction();
  const look = useLookups();
  const [student, setStudent] = useState<Ref | null>(initial);
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("");
  const [reference, setReference] = useState("");
  const [evidence, setEvidence] = useState<File>();
  const [when, setWhen] = useState(today());
  const [split, setSplit] = useState<Record<number, string> | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<Payment | null>(null);
  const info = useApi<Student & { owed: string; credit: string }>(student ? `students/${student.id}/account` : null).data;
  const invoices = useApi<Page<Invoice>>(student ? "invoices" : null, { student: student?.id, state: "due", page_size: 100 }).data?.results;
  const ready = !!info && !!invoices;
  const methods = look.money_accounts.filter((a) => a.is_active);
  const method = methods.find((a) => a.id === Number(account));
  // What each invoice will receive: the cashier's own split, or the oldest first.
  const plan = useMemo(() => {
    let left = Number(amount);
    return new Map((invoices ?? []).map((i) => {
      const part = split ? Number(split[i.id] ?? 0) : Math.min(left, Number(i.balance));
      left -= part;
      return [i.id, part];
    }));
  }, [amount, invoices, split]);
  const used = [...plan.values()].reduce((a, b) => a + b, 0);
  const extra = Number(amount) - used;
  const fields = error instanceof ApiError ? error.fields : {};

  function reset(next: Ref | null = null) {
    setStudent(next); setAmount(""); setReference(""); setEvidence(undefined); setSplit(null); setWhen(today()); setError(null); setKey(crypto.randomUUID());
  }
  async function submit() {
    setError(null);
    try {
      const payment = await save<Payment>("payments", {
        student: student!.id, account, amount, date: when, reference: method?.kind === "cash" ? "" : reference, evidence: method?.kind === "cash" ? undefined : evidence, request_key: key,
        requested: split ? [...plan].filter(([, v]) => v > 0).map(([invoice, v]) => ({ invoice, amount: v })) : undefined,
      });
      setDone(payment);
      reset();
    } catch (e) { setError(e); }
  }

  if (done)
    return (
      <Card pad>
        <div className="mx-auto max-w-lg space-y-5 py-6 text-center">
          <span className="mx-auto grid size-20 place-items-center rounded-full bg-success-bg text-success"><Check size={44} aria-hidden /></span>
          <h2 className="text-2xl font-extrabold">{done.status === "posted" ? t("Payment received", "ငွေလက်ခံပြီးပါပြီ") : t("Transfer recorded", "ငွေလွှဲ မှတ်တမ်းတင်ပြီးပါပြီ")}</h2>
          <p className="text-xl">{t(done.student.name_en, done.student.name_my)}<b className="block text-2xl">{money(done.amount)}</b></p>
          {done.status === "posted" ? <p className="text-muted">{t("Receipt number", "ပြေစာအမှတ်")} {done.number}</p> : <p>{t("Another person must check that the money arrived. Then the receipt is ready.", "ငွေရောက်ကြောင်း အခြားသူတစ်ဦး စစ်ပြီးမှ ပြေစာ ရပါမည်။")}</p>}
          <div className="flex flex-wrap justify-center gap-3">
            {done.status === "posted" && <LinkButton icon={Printer} href={`/print/receipt/${done.id}`} target="_blank">{t("Print receipt", "ပြေစာ ပုံနှိပ်ရန်")}</LinkButton>}
            <Button look="outline" onClick={() => setDone(null)}>{t("Next payment", "နောက်တစ်ဦး လက်ခံရန်")}</Button>
          </div>
        </div>
      </Card>
    );
  const owed = Number(info?.owed ?? 0);
  const transfer = !!method && method.kind !== "cash";
  return (
    <div className="max-w-3xl space-y-5">
      <Step number={1} title={t("Who is paying?", "ဘယ်ကျောင်းသားအတွက်လဲ")}>
        <FormInput type="student" label={t("Find the student", "ကျောင်းသား ရှာပါ")} value={student} onChange={reset as never} />
        {student && !ready && <Loading />}
        {student && ready && (
          <div className="mt-4">
            <p className="text-muted">{pick(info.grade)} · {t("Parent", "မိဘ")} {pick(info.guardian)} · {info.guardian_phone}</p>
            <p className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-btn bg-soft px-4 py-3 text-lg font-bold"><span>{owed ? t("Has to pay", "ပေးရန်ရှိသည်") : t("Nothing to pay", "ပေးရန် မကျန်ပါ")}</span>{owed > 0 && <span className="num text-2xl font-extrabold">{money(owed)}</span>}</p>
            {!owed && <p className="mt-2 text-muted">{t("Money taken now is kept for the next bill.", "ယခုလက်ခံသောငွေကို နောက်ငွေတောင်းခံလွှာအတွက် သိမ်းထားပါမည်။")}</p>}
            {Number(info.credit) > 0 && <p className="mt-2 rounded-btn bg-info-bg px-4 py-2 text-info">{t("The school already holds for this student", "ကျောင်းတွင် ကြိုပေးထားသောငွေ")}: <b>{money(info.credit)}</b></p>}
            {invoices.length > 0 && (
              <details open={!!split || undefined} className="mt-3">
                <summary className="min-h-(--button-height) cursor-pointer py-2 font-semibold text-brand">{t(`See the unpaid bills (${invoices.length})`, `မပေးရသေးသော ငွေတောင်းခံလွှာများ (${n(invoices.length)})`)}</summary>
                <ul className="divide-y divide-line border-y border-line">
                  {invoices.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                      <span className="min-w-40 flex-1">{t("Pay by", "နောက်ဆုံးရက်")} {date(i.due_date)}<small className="block text-muted">{i.number}</small></span>
                      <StatusBadge status={i.state} />
                      <b className="num w-32 text-end">{money(i.balance)}</b>
                      {split && <span className="w-36"><NumberInput money label={t(`Amount for ${i.number}`, `${i.number} အတွက်`)} value={split[i.id] ?? ""} onChange={(v) => setSplit({ ...split, [i.id]: v })} /></span>}
                    </li>
                  ))}
                </ul>
                {invoices.length > 1 && <button type="button" className="mt-2 min-h-(--button-height) text-start font-semibold text-brand underline underline-offset-4" onClick={() => setSplit(split ? null : {})}>{split ? t("Pay the oldest bill first", "အဟောင်းဆုံးကို အရင်ပေး") : t("Choose which bill to pay", "ပေးမည့်ဟာကို ကိုယ်တိုင်ရွေးရန်")}</button>}
              </details>
            )}
          </div>
        )}
      </Step>
      {student && ready && (
        <>
          <Step number={2} title={t("How much money?", "ငွေ ဘယ်လောက်လဲ")}>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1 [&_.field]:min-h-14 [&_.field]:text-2xl [&_.field]:font-bold"><FormInput required type="money" label={t("Amount received (Ks)", "လက်ခံရရှိငွေ (ကျပ်)")} value={amount} onChange={setAmount as never} error={fields.amount} /></div>
              {owed > 0 && <Button look="secondary" className="min-h-14" onClick={() => { setAmount(String(owed)); setSplit(null); }}>{t("All of it", "အားလုံးပေး")}: {money(owed)}</Button>}
            </div>
            {Number(amount) > 0 && Number(amount) < owed && <p className="mt-3 text-muted">{t("Still to pay after this", "ဒါပေးပြီးရင် ကျန်မည့်ငွေ")}: <b className="text-ink">{money(owed - Number(amount))}</b></p>}
            {extra > 0 && !!Number(amount) && <p className="mt-3 rounded-btn bg-warning-bg px-4 py-2 text-warning">{t(`${money(extra)} is more than the bills. It is kept for the next bill.`, `${money(extra)} ပိုနေပါတယ်။ နောက်ငွေတောင်းခံလွှာအတွက် သိမ်းထားပါမည်။`)}</p>}
            {extra < 0 && <p className="mt-3 rounded-btn bg-error-bg px-4 py-2 text-error">{t("The bills you filled in add up to more than the money received.", "ခွဲထည့်ထားသောငွေသည် လက်ခံရရှိငွေထက် များနေပါတယ်။")}</p>}
          </Step>
          <Step number={3} title={t("How was it paid?", "ဘယ်လို ပေးတာလဲ")}>
            <div className="space-y-5">
              <FormInput required type="choice" label={t("Money went to", "ငွေရောက်သည့်နေရာ")} value={account} onChange={setAccount as never} options={accountOptions(methods, pick)} error={fields.account} />
              {transfer && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormInput required label={t("Transfer number", "ငွေလွှဲအမှတ်စဉ်")} hint={t("It is on the transfer slip or screen.", "ငွေလွှဲပြေစာ သို့မဟုတ် ဖုန်းမျက်နှာပြင်တွင် ပါပါတယ်။")} value={reference} onChange={setReference as never} error={fields.reference} />
                  <FormInput type="file" label={t("Picture of the transfer", "ငွေလွှဲပြေစာပုံ")} value={evidence} onChange={setEvidence as never} />
                </div>
              )}
              <details open={!!fields.date || undefined}>
                <summary className="min-h-(--button-height) cursor-pointer py-2">{t("Date", "ရက်စွဲ")}: <b>{date(when)}</b> <span className="font-semibold text-brand underline underline-offset-4">{t("Change", "ပြောင်းရန်")}</span></summary>
                <div className="max-w-xs"><FormInput required type="date" label={t("Date of the payment", "ငွေပေးသည့်ရက်")} max={today()} value={when} onChange={setWhen as never} error={fields.date} /></div>
              </details>
              <ErrorNote error={error} />
              <Button className="min-h-14 w-full text-lg" busy={busy} disabled={!Number(amount) || !method || extra < 0 || (transfer && !reference.trim())} onClick={submit}>
                {transfer ? t("Record transfer", "ငွေလွှဲ မှတ်တမ်းတင်ရန်") : t("Take payment and make receipt", "ငွေလက်ခံပြီး ပြေစာထုတ်ရန်")}{Number(amount) > 0 && `: ${money(amount)}`}
              </Button>
              {(!Number(amount) || !method || (transfer && !reference.trim())) && <p className="text-center text-muted">{!Number(amount) ? t("Enter the amount first.", "ငွေပမာဏကို အရင်ထည့်ပါ။") : !method ? t("Choose how it was paid.", "ပေးချေနည်းကို ရွေးပါ။") : t("Enter the transfer number.", "ငွေလွှဲအမှတ်စဉ် ထည့်ပါ။")}</p>}
            </div>
          </Step>
        </>
      )}
    </div>
  );
}

/** Opens with the student already chosen when another page links here with ?student=. */
function TakePaymentFor({ id }: { id: string | null }) {
  const { data, error } = useApi<Student>(id ? `students/${id}/account` : null);
  if (error) return <ErrorNote error={error} />;
  if (id && !data) return <Loading />;
  return <TakePayment initial={id && data ? studentRef(data) : null} />;
}

function PaymentList({ check }: { check?: boolean }) {
  const { t, pick, money, date } = useLang();
  const { run, save, busy } = useAction();
  const [q, setQ] = useState("");
  const [reject, setReject] = useState<Payment | null>(null);
  return (
    <Card>
      {!check && <div className="border-b border-line p-4 sm:px-6"><SearchBar label={t("Student name or receipt number", "ကျောင်းသားအမည် သို့မဟုတ် ပြေစာအမှတ်")} value={q} onChange={setQ} /></div>}
      <PagedTable<Payment>
        path="payments" params={{ q: latin(q), status: check ? "pending" : "" }} empty={check ? t("No transfers are waiting", "စစ်ဆေးရန် ငွေလွှဲ မရှိပါ") : undefined}
        columns={[
          { label: t("Student", "ကျောင်းသား"), cell: (p) => <><b>{t(p.student.name_en, p.student.name_my)}</b><small className="block text-muted">{p.student.code} · {date(p.date)}</small></> },
          { label: t("Amount", "ပမာဏ"), end: true, cell: (p) => <b className="text-lg">{money(p.amount)}</b> },
          { label: t("Paid by", "ပေးချေနည်း"), cell: (p) => <>{pick(p.account)}{p.reference && <small className="block text-muted">{t("Transfer number", "ငွေလွှဲအမှတ်စဉ်")} {p.reference}</small>}{p.evidence && <a href={`/api/finance/files/payment/${p.id}`} target="_blank" className="flex items-center gap-1 font-semibold text-brand hover:underline"><Paperclip size={16} aria-hidden />{t("See picture", "ပုံကြည့်ရန်")}</a>}</> },
          ...(check ? [] : [
            { label: t("Status", "အခြေအနေ"), cell: (p: Payment) => <><StatusBadge status={p.status} label={p.status === "posted" ? ["Received", "လက်ခံပြီး"] : undefined} />{p.note && <small className="block text-muted">{p.note}</small>}</> },
            { label: "", end: true, cell: (p: Payment) => p.number && <LinkButton small look="outline" icon={Printer} href={`/print/receipt/${p.id}`} target="_blank">{t("Receipt", "ပြေစာ")}</LinkButton> },
          ]),
          ...(check ? [{
            label: "", end: true, cell: (p: Payment) => p.can_verify ? (
              <div className="flex justify-end gap-2">
                <Button small icon={Check} busy={busy} onClick={() => run(`payments/${p.id}/verify`, {}, ["Confirmed. The receipt is ready.", "အတည်ပြုပြီး ပြေစာ ထုတ်ပြီးပါပြီ။"])}>{t("Money arrived", "ငွေရောက်ပြီ")}</Button>
                <Button small look="outline" icon={X} onClick={() => setReject(p)}>{t("Not found", "မတွေ့ပါ")}</Button>
              </div>
            ) : <span className="whitespace-normal text-muted">{t("You recorded this. Another person checks it.", "သင်တင်ထားတာဖြစ်၍ အခြားသူ စစ်ရပါမည်။")}</span>,
          }] : []),
        ]}
      />
      {reject && (
        <FormModal
          title={t("Transfer not found", "ငွေလွှဲ မတွေ့ပါ")} submit={["Reject", "ပယ်ချမည်"]} onClose={() => setReject(null)}
          fields={[{ name: "note", label: ["Reason", "အကြောင်းရင်း"], type: "textarea", required: true }]}
          save={(v) => save(`payments/${reject.id}/reject`, v, ["Rejected. The guardian was told.", "ပယ်ချပြီး အုပ်ထိန်းသူကို အသိပေးပြီးပါပြီ။"])}
        />
      )}
    </Card>
  );
}

type Tab = "take" | "check" | "list";
function Collection() {
  const { t } = useLang();
  const params = useSearchParams();
  const asked = params.get("tab");
  const [tab, setTab] = useState<Tab>(asked === "check" || asked === "list" ? asked : "take");
  const waiting = useApi<Page<Payment>>("payments", { status: "pending", page_size: 1 }).data?.count;
  const help = {
    take: t("Follow the three steps. The receipt is made for you.", "အဆင့် ၃ ဆင့်အတိုင်း လုပ်ပါ။ ပြေစာ အလိုအလျောက် ထွက်ပါမည်။"),
    check: t("Look in the bank or wallet. Did this money arrive?", "ဘဏ် သို့မဟုတ် ဝေါလက်မှာ ကြည့်ပါ။ ဒီငွေ ရောက်ပြီလား။"),
    list: t("Find an earlier payment and print its receipt again.", "ယခင်ပေးချေမှုကို ရှာပြီး ပြေစာ ပြန်ထုတ်နိုင်ပါတယ်။"),
  };
  return (
    <>
      <PageHead title={t("Take a payment", "ငွေလက်ခံရန်")} sub={help[tab]} />
      <Tabs value={tab} onChange={setTab} items={[{ key: "take", label: t("New payment", "ငွေလက်ခံရန်") }, { key: "check", label: t("Check transfers", "ငွေလွှဲ စစ်ရန်"), count: waiting }, { key: "list", label: t("Past payments", "ယခင်ပေးချေမှုများ") }]} />
      {tab === "take" ? <TakePaymentFor id={params.get("student")} /> : <PaymentList key={tab} check={tab === "check"} />}
    </>
  );
}

export default function CollectionPage() {
  return <Suspense><Fresh /></Suspense>;
}

/** A link to this page with another student or tab starts it again, also when it is already open. */
function Fresh() {
  return <Collection key={useSearchParams().toString()} />;
}
