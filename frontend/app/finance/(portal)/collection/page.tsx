"use client";
import { Check, Paperclip, Printer, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { accountOptions } from "@/components/finance/accounts";
import type { Invoice } from "@/components/finance/InvoiceModal";
import { QrPicture } from "@/components/finance/QrPicture";
import { Button, Card, ErrorNote, FormInput, FormModal, LinkButton, Loading, NumberInput, PagedTable, PageHead, SearchBar, StatusBadge, studentRef, Tabs, type Student } from "@/components/finance/ui";
import { FinanceError, useAction, useApi, useLookups, type Page, url } from "@/lib/finance/api";
import { latin, today, useLang, type Ref } from "@/lib/finance/i18n";

export type Payment = {
  id: number; number: string; student: Student; account: Ref; account_kind: string; date: string; amount: string; reference: string; evidence: boolean;
  status: string; unallocated: string; refunded: string; note: string; created_by: Ref; verified_by: Ref | null; can_verify: boolean;
  allocations: { invoice: number; number: string; amount: string; balance: string }[];
};

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  const { n } = useLang();
  return (
    <section className="rounded-(--card-radius) border border-(--border) bg-(--surface) p-6 sm:p-6">
      <h2 className="mb-4 flex items-center gap-3 text-(length:--font-size-section) font-bold"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-(--brand-primary) text-(length:--font-size-section) text-(--on-primary)">{n(number)}</span>{title}</h2>
      {children}
    </section>
  );
}

function TakePayment({ initial }: { initial: Ref | null }) {
  const { t, n, pick, money, date, both } = useLang();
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
  const [asked, setAsked] = useState(false);
  const info = useApi<Student & { owed: string; credit: string }>(student ? `students/${student.id}/account` : null).data;
  const invoices = useApi<Page<Invoice>>(student ? "invoices" : null, { student: student?.id, state: "due", page_size: 100 }).data?.results;
  const ready = !!info && !!invoices;
  const methods = look.money_accounts.filter((a) => a.is_active);
  const method = methods.find((a) => a.id === Number(account));
  // What each invoice will receive: the cashier's own split, or the oldest first.
  const plan = useMemo(() => {
    const parts = new Map<number, number>();
    let left = Number(amount);
    for (const invoice of invoices ?? []) {
      const part = split ? Number(split[invoice.id] ?? 0) : Math.min(left, Number(invoice.balance));
      left -= part;
      parts.set(invoice.id, part);
    }
    return parts;
  }, [amount, invoices, split]);
  const used = [...plan.values()].reduce((a, b) => a + b, 0);
  const extra = Number(amount) - used;
  const fields = error instanceof FinanceError ? error.fields : {};

  const transfer = !!method && method.kind !== "cash";
  const missing = !Number(amount) ? "amount" : !method ? "account" : transfer && !reference.trim() ? "reference" : null;
  const problem = (name: string) => fields[name] ?? (asked && missing === name ? "ui.fillInThisField" : undefined);

  function reset(next: Ref | null = null) {
    setStudent(next); setAmount(""); setReference(""); setEvidence(undefined); setSplit(null); setWhen(today()); setError(null); setAsked(false); setKey(crypto.randomUUID());
  }
  async function submit() {
    setError(null);
    setAsked(true);
    if (missing || extra < 0) return;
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
        <div className="mx-auto max-w-lg space-y-6 py-6 text-center">
          <span className="mx-auto grid size-20 place-items-center rounded-full bg-(--success-bg) text-(--success)"><Check size={44} aria-hidden /></span>
          <h2 className="text-(length:--font-size-page) font-bold">{done.status === "posted" ? t("collection.paymentReceived") : t("collection.transferRecorded")}</h2>
          <p className="text-(length:--font-size-section)">{both(done.student.name_en, done.student.name_my)}<b className="block text-(length:--font-size-page)">{money(done.amount)}</b></p>
          {done.status === "posted" ? <p className="text-(--text-secondary)">{t("common.receiptNumber")} {done.number}</p> : <p>{t("collection.anotherPersonMustCheckThatThe")}</p>}
          <div className="flex flex-wrap justify-center gap-3">
            {done.status === "posted" && <LinkButton icon={Printer} href={`/finance/print/receipt/${done.id}`} target="_blank">{t("collection.printReceipt")}</LinkButton>}
            <Button look="outline" onClick={() => setDone(null)}>{t("collection.nextPayment")}</Button>
          </div>
        </div>
      </Card>
    );
  const owed = Number(info?.owed ?? 0);
  return (
    <div className="max-w-3xl space-y-6">
      <Step number={1} title={t("collection.whoIsPaying")}>
        <FormInput type="student" label={t("collection.findTheStudent")} value={student} onChange={reset as never} />
        {student && !ready && <Loading />}
        {student && ready && (
          <div className="mt-4">
            <p className="text-(--text-secondary)">{pick(info.grade)} · {t("common.parent")} {pick(info.guardian)} · {info.guardian_phone}</p>
            <p className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-(--button-radius) bg-(--brand-accent) px-4 py-3 text-(length:--font-size-section) font-bold"><span>{owed ? t("collection.hasToPay") : t("collection.nothingToPay")}</span>{owed > 0 && <span className="num text-(length:--font-size-page) font-bold">{money(owed)}</span>}</p>
            {!owed && <p className="mt-2 text-(--text-secondary)">{t("collection.moneyTakenNowIsKeptFor")}</p>}
            {Number(info.credit) > 0 && <p className="mt-2 rounded-(--button-radius) bg-(--info-bg) px-4 py-2 text-(--info)">{t("collection.theSchoolAlreadyHoldsForThis")}: <b>{money(info.credit)}</b></p>}
            {invoices.length > 0 && (
              <details open={!!split || undefined} className="mt-3">
                <summary className="min-h-(--button-height) cursor-pointer py-2 font-semibold text-(--brand-primary)">{t("collection.seeTheUnpaidBills", { invoices: n(invoices.length) })}</summary>
                <ul className="divide-y divide-(--border) border-y border-(--border)">
                  {invoices.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                      <span className="min-w-40 flex-1">{t("common.payBy")} {date(i.due_date)}<small className="block text-(--text-secondary)">{i.number}</small></span>
                      <StatusBadge status={i.state} />
                      <b className="num w-32 text-end">{money(i.balance)}</b>
                      {split && <span className="w-36"><NumberInput money label={t("collection.amountFor", { number: i.number })} value={split[i.id] ?? ""} onChange={(v) => setSplit({ ...split, [i.id]: v })} /></span>}
                    </li>
                  ))}
                </ul>
                {invoices.length > 1 && <button type="button" className="mt-2 min-h-(--button-height) text-start font-semibold text-(--brand-primary) underline underline-offset-4" onClick={() => setSplit(split ? null : {})}>{split ? t("collection.payTheOldestBillFirst") : t("collection.chooseWhichBillToPay")}</button>}
              </details>
            )}
          </div>
        )}
      </Step>
      {student && ready && (
        <>
          <Step number={2} title={t("collection.howMuchMoney")}>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1 [&_input]:h-14 [&_input]:text-(length:--font-size-page)! [&_input]:font-bold"><FormInput required type="money" label={t("collection.amountReceivedKs")} value={amount} onChange={setAmount as never} error={problem("amount")} /></div>
              {owed > 0 && <Button look="secondary" className="min-h-14" onClick={() => { setAmount(String(owed)); setSplit(null); }}>{t("collection.allOfIt")}: {money(owed)}</Button>}
            </div>
            {Number(amount) > 0 && Number(amount) < owed && <p className="mt-3 text-(--text-secondary)">{t("collection.stillToPayAfterThis")}: <b className="text-(--text-primary)">{money(owed - Number(amount))}</b></p>}
            {extra > 0 && !!Number(amount) && <p className="mt-3 rounded-(--button-radius) bg-(--warning-bg) px-4 py-2 text-(--warning)">{t("collection.isMoreThanTheBillsIt", { extraMoney: money(extra) })}</p>}
            {extra < 0 && <p className="mt-3 rounded-(--button-radius) bg-(--error-bg) px-4 py-2 text-(--error)">{t("collection.theBillsYouFilledInAdd")}</p>}
          </Step>
          <Step number={3} title={t("collection.howWasItPaid")}>
            <div className="space-y-6">
              <FormInput required type="choice" label={t("collection.moneyWentTo")} value={account} onChange={setAccount as never} options={accountOptions(methods, pick)} error={problem("account")} />
              {transfer && (method.qr || method.number) && (
                <div className="flex flex-wrap items-center gap-6 rounded-(--card-radius) border border-(--border) bg-(--background) p-4">
                  {method.qr && <QrPicture account={method} size={224} />}
                  <div className="min-w-52 flex-1 space-y-2">
                    <b className="block text-(length:--font-size-section)">{pick(method)}</b>
                    {method.number && <p>{t("collection.sendTheMoneyTo")}: <b className="num">{method.number}</b></p>}
                    {Number(amount) > 0 && <p>{t("common.amount")}: <b className="num text-(length:--font-size-page)">{money(amount)}</b></p>}
                    <p className="text-(--text-secondary)">{method.qr ? t("collection.showTheQrCodeToThe") : t("collection.giveThisNumberToTheFamily")}</p>
                  </div>
                </div>
              )}
              {transfer && (
                <div className="grid gap-6 sm:grid-cols-2">
                  <FormInput required label={t("common.transferNumber")} hint={t("collection.itIsOnTheTransferSlip")} value={reference} onChange={setReference as never} error={problem("reference")} />
                  <FormInput type="file" label={t("collection.pictureOfTheTransfer")} value={evidence} onChange={setEvidence as never} />
                </div>
              )}
              <details open={!!fields.date || undefined}>
                <summary className="min-h-(--button-height) cursor-pointer py-2">{t("common.date")}: <b>{date(when)}</b> <span className="font-semibold text-(--brand-primary) underline underline-offset-4">{t("collection.change")}</span></summary>
                <div className="max-w-xs"><FormInput required type="date" label={t("collection.dateOfThePayment")} max={today()} value={when} onChange={setWhen as never} error={fields.date} /></div>
              </details>
              <ErrorNote error={error} />
              <Button className="min-h-14 w-full text-(length:--font-size-section)" busy={busy} onClick={submit}>
                {transfer ? t("collection.recordTransfer") : t("collection.takePaymentAndMakeReceipt")}{Number(amount) > 0 && `: ${money(amount)}`}
              </Button>
              {missing && <p role="status" className={`text-center ${asked ? "font-semibold text-(--error)" : "text-(--text-secondary)"}`}>{missing === "amount" ? t("collection.enterTheAmountFirst") : missing === "account" ? t("collection.chooseHowItWasPaid") : t("collection.enterTheTransferNumber")}</p>}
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
  const { t, pick, money, date, both } = useLang();
  const { run, save, busy } = useAction();
  const [q, setQ] = useState("");
  const [reject, setReject] = useState<Payment | null>(null);
  return (
    <Card>
      {!check && <div className="border-b border-(--border) p-4 sm:px-6"><SearchBar label={t("collection.studentNameOrReceiptNumber")} value={q} onChange={setQ} /></div>}
      <PagedTable<Payment>
        path="payments" params={{ q: latin(q), status: check ? "pending" : "" }} empty={check ? t("collection.noTransfersAreWaiting") : undefined}
        columns={[
          { label: t("common.student"), cell: (p) => <><b>{both(p.student.name_en, p.student.name_my)}</b><small className="block text-(--text-secondary)">{p.student.code} · {date(p.date)}</small></> },
          { label: t("common.amount"), end: true, cell: (p) => <b className="text-(length:--font-size-section)">{money(p.amount)}</b> },
          { label: t("common.paidBy"), cell: (p) => <>{pick(p.account)}{p.reference && <small className="block text-(--text-secondary)">{t("common.transferNumber")} {p.reference}</small>}{p.evidence && <a href={url(`files/payment/${p.id}`)} target="_blank" className="flex items-center gap-1 font-semibold text-(--brand-primary) hover:underline"><Paperclip size={16} aria-hidden />{t("collection.seePicture")}</a>}</> },
          ...(check ? [] : [
            { label: t("common.status"), cell: (p: Payment) => <><StatusBadge status={p.status} label={p.status === "posted" ? "collection.received" : undefined} />{p.note && <small className="block text-(--text-secondary)">{p.note}</small>}</> },
            { label: "", end: true, cell: (p: Payment) => p.number && <LinkButton small look="outline" icon={Printer} href={`/finance/print/receipt/${p.id}`} target="_blank">{t("common.receipt")}</LinkButton> },
          ]),
          ...(check ? [{
            label: "", end: true, cell: (p: Payment) => p.can_verify ? (
              <div className="flex justify-end gap-2">
                <Button small icon={Check} busy={busy} onClick={() => run(`payments/${p.id}/verify`, {}, "collection.confirmedTheReceiptIsReady")}>{t("collection.moneyArrived")}</Button>
                <Button small look="outline" icon={X} onClick={() => setReject(p)}>{t("collection.notFound")}</Button>
              </div>
            ) : <span className="whitespace-normal text-(--text-secondary)">{t("collection.youRecordedThisAnotherPersonChecks")}</span>,
          }] : []),
        ]}
      />
      {reject && (
        <FormModal
          title={t("collection.transferNotFound")} submit={"collection.reject"} onClose={() => setReject(null)}
          fields={[{ name: "note", label: "common.reason", type: "textarea", required: true }]}
          save={(v) => save(`payments/${reject.id}/reject`, v, "collection.rejectedTheGuardianWasTold")}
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
    take: t("collection.followTheThreeStepsTheReceipt"),
    check: t("collection.lookInTheBankOrWallet"),
    list: t("collection.findAnEarlierPaymentAndPrint"),
  };
  return (
    <>
      <PageHead title={t("common.takeAPayment")} sub={help[tab]} />
      <Tabs value={tab} onChange={setTab} items={[{ key: "take", label: t("collection.newPayment") }, { key: "check", label: t("collection.checkTransfers"), count: waiting }, { key: "list", label: t("collection.pastPayments") }]} />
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
