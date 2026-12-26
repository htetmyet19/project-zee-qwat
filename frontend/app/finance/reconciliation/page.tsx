"use client";
import { Calculator, Link2, Unlink, Upload } from "lucide-react";
import { useState } from "react";
import { ACCOUNT_ICONS } from "@/components/finance/accounts";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { Button, Card, ErrorNote, Facts, FormInput, Loading, Modal, PagedTable, PageHead, Tabs } from "@/components/ui";
import { ApiError, useAction, useApi, useLookups, type MoneyAccount } from "@/lib/api";
import { today, useLang, type Ref } from "@/lib/i18n";
import { OFFICE, useUser } from "@/lib/session";

type Closing = Approvable & { account: Ref; date: string; counted: string; expected: string; difference: string; note: string };
type Line = { id: number; account: Ref; date: string; text: string; amount: string; matched: { number: string; memo: string; date: string } | null };
type Expected = { expected: number; last: string | null; unmatched_book: number; unmatched_statement: number };
type Candidate = { id: number; number: string; date: string; memo: string };

function CloseModal({ account, onClose }: { account: MoneyAccount; onClose: () => void }) {
  const { t, n, money, date, pick } = useLang();
  const { save, busy } = useAction();
  const [when, setWhen] = useState(today());
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<unknown>(null);
  const { data } = useApi<Expected>("reconciliations/expected", { account: account.id, date: when });
  const cash = account.kind === "cash";
  const gap = data && counted !== "" ? Number(counted) - Number(data.expected) : null;
  const fields = error instanceof ApiError ? error.fields : {};
  async function go() {
    setError(null);
    try {
      await save("reconciliations", { account: account.id, date: when, counted, note }, ["Sent for approval", "ခွင့်ပြုချက် တောင်းပြီးပါပြီ"]);
      onClose();
    } catch (e) { setError(e); }
  }
  return (
    <Modal title={pick(account)} onClose={onClose} footer={<><Button look="outline" onClick={onClose}>{t("Cancel", "မလုပ်တော့ပါ")}</Button><Button busy={busy} disabled={counted === "" || (!!gap && !note.trim())} onClick={go}>{t("Send for approval", "ခွင့်ပြုချက်တောင်းရန်")}</Button></>}>
      <FormInput required type="date" max={today()} label={cash ? t("Counted on", "ရေတွက်သည့်ရက်") : t("Statement date", "ဘဏ်ရှင်းတမ်းရက်စွဲ")} value={when} onChange={setWhen as never} error={fields.date} />
      {!data ? <Loading /> : (
        <Facts items={[
          [t("There should be", "ရှိသင့်သောငွေ"), money(data.expected)], [t("Last checked", "နောက်ဆုံး စစ်ခဲ့သည့်ရက်"), data.last ? date(data.last) : "—"],
          ...(cash ? [] : [[t("Bank lines without a match", "မတွဲရသေးသော ဘဏ်စာရင်း"), n(data.unmatched_statement)] as [string, string], [t("School records without a match", "မတွဲရသေးသော ကျောင်းစာရင်း"), n(data.unmatched_book)] as [string, string]]),
        ]} />
      )}
      <FormInput required type="money" label={cash ? t("Cash you counted (Ks)", "ရေတွက်ရရှိသော ငွေသား (ကျပ်)") : t("Closing balance on the statement (Ks)", "ဘဏ်ရှင်းတမ်းပါ လက်ကျန် (ကျပ်)")} value={counted} onChange={setCounted as never} error={fields.counted} />
      {gap !== null && (gap === 0
        ? <p className="rounded-btn bg-success-bg px-3 py-2 font-semibold text-success">{t("Correct! The amounts are the same.", "မှန်ပါတယ်။ ငွေပမာဏ တူပါတယ်။")}</p>
        : <p className="rounded-btn bg-warning-bg px-3 py-2 font-semibold text-warning">{gap > 0 ? t(`${money(gap)} more than there should be`, `ရှိသင့်တာထက် ${money(gap)} ပိုနေ`) : t(`${money(-gap)} less than there should be`, `ရှိသင့်တာထက် ${money(-gap)} လိုနေ`)}</p>)}
      {!!gap && <FormInput required type="textarea" label={t("Why is it different?", "ဘာကြောင့် ကွာတာလဲ")} value={note} onChange={setNote as never} />}
      <p className="text-muted">{t("After approval, payments on or before this date can no longer be added or changed here.", "ခွင့်ပြုပြီးပါက ဒီရက်အထိ ဒီငွေစာရင်းတွင် စာရင်းသစ် ထပ်သွင်း၍ မရတော့ပါ။")}</p>
      <ErrorNote error={error} />
    </Modal>
  );
}

function MatchModal({ line, onClose }: { line: Line; onClose: () => void }) {
  const { t, money, date } = useLang();
  const { run, busy } = useAction();
  const { data } = useApi<Candidate[]>(`statement/${line.id}/candidates`);
  return (
    <Modal title={t("Which school record is this?", "ကိုက်ညီသော စာရင်းရှာရန်")} onClose={onClose}>
      <p><b>{line.text}</b> · {date(line.date)} · <b className="num">{money(line.amount)}</b></p>
      {!data ? <Loading /> : !data.length ? <p className="text-muted">{t("No entry has this amount within three days. Record the payment or expense first.", "သုံးရက်အတွင်း ဒီပမာဏနှင့် ကိုက်ညီသော စာရင်း မရှိပါ။ ငွေပေးချေမှု သို့မဟုတ် စရိတ်ကို အရင်သွင်းပါ။")}</p> : (
        <ul className="divide-y divide-line">
          {data.map((c) => <li key={c.id} className="flex items-center gap-3 py-2"><span className="flex-1"><b>{c.number}</b> {c.memo}<small className="block text-muted">{date(c.date)}</small></span><Button small busy={busy} icon={Link2} onClick={async () => { if (await run(`statement/${line.id}/match`, { journal_line: c.id }, ["Matched", "တွဲပြီးပါပြီ"])) onClose(); }}>{t("Match", "တွဲရန်")}</Button></li>)}
        </ul>
      )}
    </Modal>
  );
}

export default function Reconciliation() {
  const { t, n, money, date, pick } = useLang();
  const { can } = useUser();
  const { save, run, busy } = useAction();
  const look = useLookups();
  const office = can(OFFICE);
  const [tab, setTab] = useState<"close" | "statement">("close");
  const [closing, setClosing] = useState<MoneyAccount | null>(null);
  const [matching, setMatching] = useState<Line | null>(null);
  const [account, setAccount] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [file, setFile] = useState<File>();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<{ added: number; repeated: number; matched: number } | null>(null);
  const accounts = look.money_accounts.filter((a) => office || a.kind === "cash");
  const banks = look.money_accounts.filter((a) => a.kind !== "cash");
  async function upload() {
    setError(null);
    try { setResult(await save("statement/upload", { account, file })); } catch (e) { setError(e); }
  }
  return (
    <>
      <PageHead title={t("Count the money", "ငွေရေတွက် စစ်ဆေးရန်")} sub={t("Make sure the real money is the same as the money in the system.", "လက်ထဲရှိငွေနှင့် စနစ်ထဲရှိစာရင်း တူမတူ စစ်ပါ။")}>
        {tab === "statement" && <Button icon={Upload} onClick={() => { setResult(null); setFile(undefined); setError(null); setUploading(true); }}>{t("Add a bank file", "ဘဏ်ဖိုင် ထည့်ရန်")}</Button>}
      </PageHead>
      {office && <Tabs value={tab} onChange={setTab} items={[{ key: "close", label: t("Count", "ရေတွက်ရန်") }, { key: "statement", label: t("Compare with the bank", "ဘဏ်စာရင်းနှင့် တိုက်ရန်") }]} />}
      {tab === "close" ? (
        <>
          <ul className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {accounts.map((a) => {
              const Icon = ACCOUNT_ICONS[a.kind];
              return (
                <li key={a.id} className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
                  <div className="flex items-center gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-btn bg-soft text-brand"><Icon size={24} aria-hidden /></span><span><b className="block text-lg">{pick(a)}</b><small className="text-muted">{a.kind === "cash" ? t("Count the notes in the drawer", "အံဆွဲထဲက ငွေစက္ကူကို ရေတွက်ပါ") : t("Look at the balance on the statement", "ရှင်းတမ်းပါ လက်ကျန်ကို ကြည့်ပါ")}</small></span></div>
                  <Button className="mt-auto" icon={Calculator} aria-label={`${a.kind === "cash" ? t("Count", "ရေတွက်ရန်") : t("Check", "စစ်ရန်")} ${pick(a)}`} onClick={() => setClosing(a)}>{a.kind === "cash" ? t("Count the cash", "ငွေသား ရေတွက်ရန်") : t("Check the balance", "လက်ကျန် စစ်ရန်")}</Button>
                </li>
              );
            })}
          </ul>
          <Card title={t("Earlier counts", "ယခင် ရေတွက်မှုများ")}>
            <PagedTable<Closing>
              path="reconciliations"
              columns={[
                { label: t("Account", "ငွေစာရင်း"), cell: (c) => <><b>{pick(c.account)}</b><small className="block text-muted">{date(c.date)}</small></> },
                { label: t("In the system", "စာရင်းအရ"), end: true, cell: (c) => money(c.expected) }, { label: t("Counted", "ရေတွက်ရငွေ"), end: true, cell: (c) => money(c.counted) },
                { label: t("Difference", "ကွာဟချက်"), end: true, cell: (c) => <span className={Number(c.difference) ? "font-bold text-error" : "font-semibold text-success"}>{Number(c.difference) ? money(c.difference) : t("None", "မကွာပါ")}</span> },
                { label: t("Status", "အခြေအနေ"), cell: (c) => <><ApprovalCell item={c} what={<><b>{pick(c.account)} · {date(c.date)}</b><br />{t("Counted", "ရေတွက်ရငွေ")} {money(c.counted)}{Number(c.difference) !== 0 && <> · {t("Difference", "ကွာဟချက်")} {money(c.difference)}</>}</>} />{c.note && <small className="block text-muted">{c.note}</small>}</> },
              ]}
            />
          </Card>
        </>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-4 border-b border-line p-4">
            <select aria-label={t("Account", "ငွေစာရင်း")} className="field w-auto" value={account} onChange={(e) => setAccount(e.target.value)}><option value="">{t("Every account", "ငွေစာရင်းအားလုံး")}</option>{banks.map((a) => <option key={a.id} value={a.id}>{pick(a)}</option>)}</select>
            <FormInput type="check" label={t("Only show lines without a match", "မတွဲရသေးသည်များသာ")} value={onlyOpen} onChange={setOnlyOpen as never} />
          </div>
          <PagedTable<Line>
            path="statement" params={{ account, open: onlyOpen ? 1 : "" }} empty={t("Nothing to compare. Add a bank file to begin.", "တိုက်စစ်ရန် မရှိပါ။ စတင်ရန် ဘဏ်ဖိုင် ထည့်ပါ။")}
            columns={[
              { label: t("Date", "ရက်စွဲ"), cell: (l) => date(l.date) }, { label: t("In the bank file", "ဘဏ်ဖိုင်ပါ"), cell: (l) => <>{l.text}<small className="block text-muted">{pick(l.account)}</small></> },
              { label: t("Amount", "ပမာဏ"), end: true, cell: (l) => <b>{money(l.amount)}</b> }, { label: t("School record", "ကျောင်းစာရင်း"), cell: (l) => l.matched ? <>{l.matched.number}<small className="block text-muted">{l.matched.memo}</small></> : "—" },
              { label: "", end: true, cell: (l) => l.matched ? <Button small look="outline" icon={Unlink} busy={busy} onClick={() => run(`statement/${l.id}/match`, {}, ["Match removed", "တွဲထားမှု ဖြုတ်ပြီးပါပြီ"])}>{t("Undo", "ပြန်ဖြုတ်")}</Button> : <Button small icon={Link2} onClick={() => setMatching(l)}>{t("Match", "တွဲရန်")}</Button> },
            ]}
          />
        </Card>
      )}
      {closing && <CloseModal account={closing} onClose={() => setClosing(null)} />}
      {matching && <MatchModal line={matching} onClose={() => setMatching(null)} />}
      {uploading && (
        <Modal title={t("Add a bank file", "ဘဏ်ဖိုင် ထည့်ရန်")} onClose={() => setUploading(false)} footer={result ? <Button onClick={() => setUploading(false)}>{t("Done", "ပြီးပါပြီ")}</Button> : <Button busy={busy} disabled={!account || !file} onClick={upload}>{t("Add", "ထည့်မည်")}</Button>}>
          {result ? <Facts items={[[t("New lines", "အသစ်"), n(result.added)], [t("Already imported", "သွင်းပြီးသား"), n(result.repeated)], [t("Matched by itself", "အလိုအလျောက် တွဲပြီး"), n(result.matched)]]} /> : (
            <>
              <FormInput required type="select" label={t("Account", "ငွေစာရင်း")} value={account} onChange={setAccount as never} options={banks.map((a) => ({ value: a.id, label: pick(a) }))} />
              <div><label className="mb-1 block font-semibold" htmlFor="statement-file">{t("Excel or CSV file", "Excel သို့မဟုတ် CSV ဖိုင်")}</label><input id="statement-file" type="file" accept=".csv,.xlsx" className="field" onChange={(e) => setFile(e.target.files?.[0])} /></div>
              <p className="text-muted">{t("The first row must have: date, description, amount. Money out is a negative amount.", "ပထမအတန်းတွင် date, description, amount ပါရပါမည်။ ထွက်ငွေကို အနုတ်ဖြင့် ရေးပါ။")}</p>
              <ErrorNote error={error} />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
