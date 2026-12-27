"use client";
import { Paperclip, Plus } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import type { Invoice } from "@/components/finance/InvoiceModal";
import { Button, Card, FormModal, PagedTable, PageHead, refs, SearchBar } from "@/components/finance/ui";
import { currentYear, useAction, useApi, useLookups, type Page, url } from "@/lib/finance/api";
import { latin, today, useLang, type Ref, type Text } from "@/lib/finance/i18n";
import { useStudentChoice } from "@/lib/finance/useStudentChoice";

type Concession = Approvable & { student: Ref; kind: string; category: Ref | null; invoice: Ref | null; percent: string | null; amount: string | null; starts: string; ends: string; reason: string; evidence: boolean };
const KINDS: Record<string, Text> = { scholarship: "concessions.scholarship", sibling: "concessions.siblingDiscount", waiver: "concessions.feeWaiver", other: "common.other" };

export default function Concessions() {
  const { t, tx, pick, money, digits, date } = useLang();
  const { save } = useAction();
  const look = useLookups();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const choice = useStudentChoice();
  const invoices = useApi<Page<Invoice>>(choice.id ? "invoices" : null, { student: choice.id, page_size: 100 }).data?.results ?? [];
  const year = currentYear(look);
  const off = (c: Concession) => (c.percent !== null ? `${digits(Number(c.percent))}%` : money(c.amount!));
  return (
    <>
      <PageHead title={t("common.discounts")} sub={t("concessions.forScholarshipsBrothersAndSistersAnd")}>
        <Button icon={Plus} onClick={() => { choice.clear(); setAdding(true); }}>{t("concessions.newDiscount")}</Button>
      </PageHead>
      <Card>
        <div className="border-b border-(--border) p-4"><SearchBar label={t("concessions.studentName")} value={q} onChange={setQ} /></div>
        <PagedTable<Concession>
          path="concessions" params={{ q: latin(q) }}
          columns={[
            { label: t("common.student"), cell: (c) => <><b>{pick(c.student)}</b><small className="block text-(--text-secondary)">{c.student.code}</small></> },
            { label: t("common.discount"), cell: (c) => <><b className="text-(length:--font-size-section)">{off(c)}</b><small className="block text-(--text-secondary)">{tx(KINDS[c.kind])} · {c.category ? pick(c.category) : t("concessions.allFees")}</small></> },
            { label: t("concessions.why"), cell: (c) => <>{c.reason}<small className="block text-(--text-secondary)">{c.invoice ? pick(c.invoice) : `${t("concessions.until")} ${date(c.ends)}`}</small>{c.evidence && <a href={url(`files/concession/${c.id}`)} target="_blank" className="inline-flex items-center gap-1 font-semibold text-(--brand-primary) hover:underline"><Paperclip size={15} aria-hidden />{t("concessions.seeTheProof")}</a>}</> },
            { label: t("common.status"), cell: (c) => <ApprovalCell item={c} what={<><b>{pick(c.student)}: {off(c)}</b><br />{tx(KINDS[c.kind])} · {c.reason}</>} /> },
          ]}
        />
      </Card>
      {adding && (
        <FormModal
          title={t("concessions.newDiscount")} submit={"common.sendForApproval"} onClose={() => setAdding(false)}
          initial={{ use: "new", how: "percent", starts: today(), ends: year?.end ?? today() }}
          fields={(v) => {
            choice.watch(v.student);
            return [
              { name: "student", label: "common.student", type: "student", required: true },
              { name: "kind", label: "concessions.kindOfDiscount", type: "select", required: true, full: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })) },
              { name: "category", label: "concessions.whichFee", more: true, type: "select", options: refs(look.fee_categories, pick), empty: t("concessions.allFees2") },
              { name: "use", label: "concessions.useItOn", more: true, type: "select", required: true, options: [{ value: "new", label: t("concessions.newBillsInTheseDates") }, { value: "one", label: t("concessions.oneBillAlreadySent") }] },
              { name: "invoice", label: "common.bill", more: true, type: "select", required: true, show: (x) => x.use === "one", options: invoices.map((i) => ({ value: i.id, label: `${i.number} (${money(i.balance)})` })) },
              { name: "how", label: "concessions.howIsItTakenOff", type: "choice", required: true, options: [{ value: "percent", label: t("concessions.percent") }, { value: "amount", label: t("concessions.amountInKs") }] },
              { name: "percent", label: "common.percent", type: "number", required: true, show: (x) => x.how === "percent" },
              { name: "amount", label: "concessions.amountOffEachBill", type: "money", required: true, show: (x) => x.how === "amount" },
              { name: "starts", label: "common.from", more: true, type: "date", required: true, show: (x) => x.use === "new" },
              { name: "ends", label: "common.until", more: true, type: "date", required: true, show: (x) => x.use === "new" },
              { name: "reason", label: "common.reason", type: "textarea", required: true },
              { name: "evidence", label: "concessions.proofPictureOrPdf", more: true, type: "file" },
            ];
          }}
          save={({ use, how, ...v }) => save("concessions", { ...v, student: v.student.id, invoice: use === "one" ? v.invoice : undefined, percent: how === "percent" ? v.percent : undefined, amount: how === "amount" ? v.amount : undefined }, "common.sentForApproval")}
        />
      )}
    </>
  );
}
