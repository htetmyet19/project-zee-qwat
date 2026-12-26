"use client";
import { BellRing, CalendarPlus, CirclePlus, HandCoins, Phone } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { InvoiceModal, type Invoice } from "@/components/finance/InvoiceModal";
import { Button, Card, FormModal, LinkButton, Modal, MoreMenu, PagedTable, PageHead, Tabs, type Student } from "@/components/finance/ui";
import { useAction } from "@/lib/finance/api";
import { today, useLang, type Ref } from "@/lib/finance/i18n";
import { OFFICE } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

type Extension = Approvable & { invoice: Ref; student: Student; old_due_date: string; new_due_date: string; reason: string };
const lateDays = (due: string) => Math.max(0, Math.round((Date.parse(today()) - Date.parse(due)) / 86_400_000));

export default function Outstanding() {
  const { t, n, money, date, pick, both } = useLang();
  const { can } = useUser();
  const { run, save, busy } = useAction();
  const [tab, setTab] = useState<"overdue" | "due" | "extensions">("overdue");
  const [open, setOpen] = useState<Invoice | null>(null);
  const [extend, setExtend] = useState<Invoice | null>(null);
  const [late, setLate] = useState(false);
  const [all, setAll] = useState(false);
  const remind = (body: Record<string, unknown>) => run("invoices/remind", body, "outstanding.theReminderIsInTheFamilys");
  return (
    <>
      <PageHead title={t("common.whoStillOwes")} sub={t("outstanding.callTheFamilySendAReminder")}>
        <MoreMenu items={[{ label: t("outstanding.addLateFees"), icon: CirclePlus, onClick: () => setLate(true), show: can(OFFICE) }]} />
        <Button icon={BellRing} onClick={() => setAll(true)}>{t("outstanding.remindAllLateFamilies")}</Button>
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[
        { key: "overdue", label: t("outstanding.late") }, { key: "due", label: t("outstanding.everyoneWhoOwes") }, { key: "extensions", label: t("outstanding.askedForMoreTime") },
      ]} />
      <Card>
        {tab === "extensions" ? (
          <PagedTable<Extension>
            path="extensions"
            columns={[
              { label: t("common.student"), cell: (e) => <><b>{both(e.student.name_en, e.student.name_my)}</b><small className="block text-(--text-secondary)">{pick(e.invoice)}</small></> },
              { label: t("outstanding.newDate"), cell: (e) => <><b>{date(e.new_due_date)}</b><small className="block text-(--text-secondary)">{t("outstanding.before")}: {date(e.old_due_date)}</small></> },
              { label: t("common.reason"), cell: (e) => e.reason }, { label: t("common.status"), cell: (e) => <ApprovalCell item={e} what={<><b>{both(e.student.name_en, e.student.name_my)}</b><br />{t("outstanding.mayPayUntil")} {date(e.new_due_date)}</>} /> },
            ]}
          />
        ) : (
          <PagedTable<Invoice>
            path="invoices" params={{ state: tab }} onRow={setOpen} empty={t("outstanding.everyoneHasPaid")}
            columns={[
              { label: t("common.student"), cell: (i) => <><button type="button" onClick={() => setOpen(i)} className="text-start font-bold underline-offset-4 hover:underline">{both(i.student.name_en, i.student.name_my)}</button><small className="block text-(--text-secondary)">{pick(i.student.grade)} · {i.student.code}</small></> },
              { label: t("common.parent"), cell: (i) => <>{pick(i.student.guardian)}<a href={`tel:${i.student.guardian_phone}`} className="flex items-center gap-1 font-semibold text-(--brand-primary) hover:underline max-[700px]:justify-end"><Phone size={15} aria-hidden />{i.student.guardian_phone}</a></> },
              { label: t("outstanding.hasToPay"), end: true, cell: (i) => <><b className="text-(length:--font-size-section)">{money(i.balance)}</b>{lateDays(i.due_date) > 0 ? <small className="block font-semibold text-(--error)">{t("outstanding.daysLate", { dueDate: n(lateDays(i.due_date)) })}</small> : <small className="block text-(--text-secondary)">{t("outstanding.by")} {date(i.due_date)}</small>}</> },
              { label: "", end: true, cell: (i) => (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button small look="outline" icon={BellRing} disabled={busy} onClick={() => remind({ invoices: [i.id] })}>{t("outstanding.remind")}</Button>
                  <LinkButton small icon={HandCoins} href={`/finance/collection?student=${i.student.id}`}>{t("outstanding.takePayment")}</LinkButton>
                </div>
              ) },
            ]}
          />
        )}
      </Card>
      {open && <InvoiceModal id={open.id} onClose={() => setOpen(null)} action={<Button look="outline" icon={CalendarPlus} onClick={() => { setExtend(open); setOpen(null); }}>{t("outstanding.askForMoreTime")}</Button>} />}
      {extend && (
        <FormModal
          title={`${t("outstanding.askForMoreTime2")}: ${extend.number}`} onClose={() => setExtend(null)} submit={"common.sendForApproval"}
          fields={[{ name: "new_due_date", label: "outstanding.newDueDate", type: "date", required: true, min: today(), full: true }, { name: "reason", label: "common.reason", type: "textarea", required: true }]}
          save={(v) => save("extensions", { ...v, invoice: extend.id }, "common.sentForApproval")}
        />
      )}
      {all && (
        <Modal title={t("outstanding.remindAllLateFamilies2")} onClose={() => setAll(false)} footer={<><Button look="outline" onClick={() => setAll(false)}>{t("common.cancel")}</Button><Button icon={BellRing} busy={busy} onClick={async () => { await remind({ all_overdue: true }); setAll(false); }}>{t("outstanding.sendReminders")}</Button></>}>
          <p>{t("outstanding.eachLateBillGetsOneMessage")}</p>
        </Modal>
      )}
      {late && (
        <Modal title={t("outstanding.addLateFees2")} onClose={() => setLate(false)} footer={<><Button look="outline" onClick={() => setLate(false)}>{t("common.cancel")}</Button><Button busy={busy} onClick={async () => { await run("invoices/late-fees", {}, "outstanding.lateFeesAdded"); setLate(false); }}>{t("outstanding.addLateFees3")}</Button></>}>
          <p>{t("outstanding.everyBillThatIsPastIts")}</p>
        </Modal>
      )}
    </>
  );
}
