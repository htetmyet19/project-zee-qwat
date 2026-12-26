"use client";
import { BellRing, CalendarPlus, CirclePlus, HandCoins, Phone } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { InvoiceModal, type Invoice } from "@/components/finance/InvoiceModal";
import { Button, Card, FormModal, LinkButton, Modal, MoreMenu, PagedTable, PageHead, Tabs, type Student } from "@/components/ui";
import { useAction } from "@/lib/api";
import { today, useLang, type Ref } from "@/lib/i18n";
import { OFFICE, useUser } from "@/lib/session";

type Extension = Approvable & { invoice: Ref; student: Student; old_due_date: string; new_due_date: string; reason: string };
const lateDays = (due: string) => Math.max(0, Math.round((Date.parse(today()) - Date.parse(due)) / 86_400_000));

export default function Outstanding() {
  const { t, n, money, date, pick } = useLang();
  const { can } = useUser();
  const { run, save, busy } = useAction();
  const [tab, setTab] = useState<"overdue" | "due" | "extensions">("overdue");
  const [open, setOpen] = useState<Invoice | null>(null);
  const [extend, setExtend] = useState<Invoice | null>(null);
  const [late, setLate] = useState(false);
  const [all, setAll] = useState(false);
  const remind = (body: Record<string, unknown>) => run("invoices/remind", body, ["The reminder is in the family's messages", "သတိပေးစာကို မိဘထံ ပို့ပြီးပါပြီ"]);
  return (
    <>
      <PageHead title={t("Who still owes", "ပေးရန်ကျန်သူများ")} sub={t("Call the family, send a reminder, or take the payment. Press a name to see the bill.", "မိဘကို ဖုန်းခေါ်၊ သတိပေး သို့မဟုတ် ငွေလက်ခံပါ။ အမည်ကိုနှိပ်ပြီး ငွေတောင်းခံလွှာ ကြည့်နိုင်ပါတယ်။")}>
        <MoreMenu items={[{ label: t("Add late fees", "နောက်ကျကြေး ထည့်ရန်"), icon: CirclePlus, onClick: () => setLate(true), show: can(OFFICE) }]} />
        <Button icon={BellRing} onClick={() => setAll(true)}>{t("Remind all late families", "ရက်လွန်သူအားလုံး သတိပေးရန်")}</Button>
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[
        { key: "overdue", label: t("Late", "ရက်လွန်နေသူများ") }, { key: "due", label: t("Everyone who owes", "ပေးရန်ကျန်သူအားလုံး") }, { key: "extensions", label: t("Asked for more time", "ရက်တိုးတောင်းသူများ") },
      ]} />
      <Card>
        {tab === "extensions" ? (
          <PagedTable<Extension>
            path="extensions"
            columns={[
              { label: t("Student", "ကျောင်းသား"), cell: (e) => <><b>{t(e.student.name_en, e.student.name_my)}</b><small className="block text-muted">{pick(e.invoice)}</small></> },
              { label: t("New date", "ရက်အသစ်"), cell: (e) => <><b>{date(e.new_due_date)}</b><small className="block text-muted">{t("before", "မူလ")}: {date(e.old_due_date)}</small></> },
              { label: t("Reason", "အကြောင်းရင်း"), cell: (e) => e.reason }, { label: t("Status", "အခြေအနေ"), cell: (e) => <ApprovalCell item={e} what={<><b>{t(e.student.name_en, e.student.name_my)}</b><br />{t("May pay until", "ပေးရမည့် နောက်ဆုံးရက်")} {date(e.new_due_date)}</>} /> },
            ]}
          />
        ) : (
          <PagedTable<Invoice>
            path="invoices" params={{ state: tab }} onRow={setOpen} empty={t("Everyone has paid", "အားလုံး ပေးချေပြီးပါပြီ")}
            columns={[
              { label: t("Student", "ကျောင်းသား"), cell: (i) => <><button type="button" onClick={() => setOpen(i)} className="text-start font-bold underline-offset-4 hover:underline">{t(i.student.name_en, i.student.name_my)}</button><small className="block text-muted">{pick(i.student.grade)} · {i.student.code}</small></> },
              { label: t("Parent", "မိဘ"), cell: (i) => <>{pick(i.student.guardian)}<a href={`tel:${i.student.guardian_phone}`} className="flex items-center gap-1 font-semibold text-brand hover:underline max-[700px]:justify-end"><Phone size={15} aria-hidden />{i.student.guardian_phone}</a></> },
              { label: t("Has to pay", "ပေးရန်"), end: true, cell: (i) => <><b className="text-lg">{money(i.balance)}</b>{lateDays(i.due_date) > 0 ? <small className="block font-semibold text-error">{t(`${lateDays(i.due_date)} ${lateDays(i.due_date) === 1 ? "day" : "days"} late`, `${n(lateDays(i.due_date))} ရက် နောက်ကျ`)}</small> : <small className="block text-muted">{t("by", "နောက်ဆုံးရက်")} {date(i.due_date)}</small>}</> },
              { label: "", end: true, cell: (i) => (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button small look="outline" icon={BellRing} disabled={busy} onClick={() => remind({ invoices: [i.id] })}>{t("Remind", "သတိပေး")}</Button>
                  <LinkButton small icon={HandCoins} href={`/finance/collection?student=${i.student.id}`}>{t("Take payment", "ငွေလက်ခံ")}</LinkButton>
                </div>
              ) },
            ]}
          />
        )}
      </Card>
      {open && <InvoiceModal id={open.id} onClose={() => setOpen(null)} action={<Button look="outline" icon={CalendarPlus} onClick={() => { setExtend(open); setOpen(null); }}>{t("Ask for more time", "ရက်တိုးတောင်းရန်")}</Button>} />}
      {extend && (
        <FormModal
          title={`${t("Ask for more time", "ရက်တိုးတောင်းခံရန်")}: ${extend.number}`} onClose={() => setExtend(null)} submit={["Send for approval", "ခွင့်ပြုချက်တောင်းရန်"]}
          fields={[{ name: "new_due_date", label: ["New due date", "နောက်ဆုံးရက်အသစ်"], type: "date", required: true, min: today(), full: true }, { name: "reason", label: ["Reason", "အကြောင်းရင်း"], type: "textarea", required: true }]}
          save={(v) => save("extensions", { ...v, invoice: extend.id }, ["Sent for approval", "ခွင့်ပြုချက် တောင်းပြီးပါပြီ"])}
        />
      )}
      {all && (
        <Modal title={t("Remind all late families?", "ရက်လွန်သူအားလုံးကို သတိပေးမလား")} onClose={() => setAll(false)} footer={<><Button look="outline" onClick={() => setAll(false)}>{t("Cancel", "မလုပ်တော့ပါ")}</Button><Button icon={BellRing} busy={busy} onClick={async () => { await remind({ all_overdue: true }); setAll(false); }}>{t("Send reminders", "သတိပေးစာ ပို့မည်")}</Button></>}>
          <p>{t("Each late bill gets one message in the parent portal. Families already reminded today do not get another one.", "ရက်လွန် ငွေတောင်းခံလွှာတစ်စောင်လျှင် မိဘစာမျက်နှာသို့ သတိပေးစာ တစ်စောင် ပို့ပါမည်။ ဒီနေ့ သတိပေးပြီးသားကို ထပ်မပို့ပါ။")}</p>
        </Modal>
      )}
      {late && (
        <Modal title={t("Add late fees?", "နောက်ကျကြေး ထည့်မလား")} onClose={() => setLate(false)} footer={<><Button look="outline" onClick={() => setLate(false)}>{t("Cancel", "မလုပ်တော့ပါ")}</Button><Button busy={busy} onClick={async () => { await run("invoices/late-fees", {}, ["Late fees added", "နောက်ကျကြေး ထည့်ပြီးပါပြီ"]); setLate(false); }}>{t("Add late fees", "ထည့်မည်")}</Button></>}>
          <p>{t("Every bill that is past its extra days gets the late fee set in the fee prices. A bill gets it only once.", "သတ်မှတ်ရက်ကျော်နေသော ငွေတောင်းခံလွှာတိုင်းတွင် ကြေးနှုန်းဇယားပါ နောက်ကျကြေးကို ထည့်ပါမည်။ တစ်စောင်လျှင် တစ်ကြိမ်သာ ဖြစ်ပါတယ်။")}</p>
        </Modal>
      )}
    </>
  );
}
