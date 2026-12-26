"use client";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { LineRows, PlainSelect } from "@/components/finance/LineRows";
import { Button, Card, EmptyState, ErrorNote, FormModal, Loading, NumberInput, PageHead, refs, type Values } from "@/components/ui";
import { useAction, useApi, useLookups, type Page } from "@/lib/api";
import { useLang, type Ref, type Text } from "@/lib/i18n";

type Budget = Approvable & {
  name_en: string; name_my: string; kind: string; start: string; end: string; revises: Ref | null;
  lines: { category: Ref; amount: string }[]; usage: { category: Ref; amount: number; paid: number; committed: number; left: number }[];
};
const KINDS: Record<string, Text> = { annual: ["Whole year", "တစ်နှစ်စာ"], term: ["One term", "စာသင်ကာလ"], event: ["Event", "ပွဲ"] };

export default function Budgets() {
  const { t, tx, pick, money, date } = useLang();
  const { save } = useAction();
  const look = useLookups();
  const { data, error } = useApi<Page<Budget>>("budgets", { page_size: 100 });
  const [form, setForm] = useState<Values | null>(null);
  const [old, setOld] = useState(false);
  const revise = (b: Budget) => setForm({ revises: b.id, name_en: b.name_en, name_my: b.name_my, kind: b.kind, start: b.start, end: b.end, lines: b.lines.map((l) => ({ category: l.category.id, amount: String(Number(l.amount)) })) });
  const past = (b: Budget) => ["replaced", "rejected"].includes(b.status);
  const shown = data?.results.filter((b) => old || !past(b));
  return (
    <>
      <PageHead title={t("Budget", "ဘတ်ဂျက်")} sub={t("How much you planned to spend, and how much is left.", "သုံးရန် လျာထားငွေနှင့် ကျန်ငွေကို ကြည့်နိုင်ပါတယ်။")}>
        <Button icon={Plus} onClick={() => setForm({ kind: "annual", lines: [{ category: "", amount: "" }] })}>{t("New budget", "ဘတ်ဂျက်အသစ်")}</Button>
      </PageHead>
      {error ? <ErrorNote error={error} /> : !shown ? <Loading /> : !shown.length ? <Card><EmptyState>{t("No budget yet", "ဘတ်ဂျက် မရှိသေးပါ")}</EmptyState></Card> : (
        <div className="space-y-5">
          {shown.map((b) => (
            <Card key={b.id} title={<>{t(b.name_en, b.name_my)}<small className="block font-normal text-muted">{tx(KINDS[b.kind])} · {date(b.start)} – {date(b.end)}</small></>}
              action={<><ApprovalCell item={b} what={<b>{t("Budget", "ဘတ်ဂျက်")}: {t(b.name_en, b.name_my)}</b>} />{b.status === "approved" && <Button small look="outline" icon={Pencil} onClick={() => revise(b)}>{t("Change", "ပြင်ရန်")}</Button>}</>}>
              <ul className="divide-y divide-line">
                {b.usage.map((u) => {
                  const used = u.amount - u.left;
                  const part = u.amount ? used / u.amount : used ? 2 : 0;
                  return (
                    <li key={u.category.id} className="px-5 py-4 sm:px-6">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4"><b>{pick(u.category)}</b><b className={`num ${u.left < 0 ? "text-error" : "text-success"}`}>{u.left < 0 ? t(`${money(-u.left)} too much`, `${money(-u.left)} ပိုသုံးထား`) : t(`${money(u.left)} left`, `${money(u.left)} ကျန်`)}</b></div>
                      <div className="my-2 h-3 overflow-hidden rounded-full bg-soft"><div className={`h-full rounded-full ${part > 1 ? "bg-error" : "bg-brand"}`} style={{ width: `${Math.min(part, 1) * 100}%` }} /></div>
                      <small className="text-muted">{t(`Used ${money(used)} of ${money(u.amount)}`, `${money(u.amount)} အနက် ${money(used)} သုံးပြီး`)}{Number(u.committed) > 0 && t(` (${money(u.committed)} approved but not paid yet)`, ` (${money(u.committed)} ခွင့်ပြုပြီး မပေးရသေး)`)}</small>
                    </li>
                  );
                })}
              </ul>
              <p className="flex flex-wrap justify-between gap-x-4 border-t border-line bg-soft px-5 py-4 text-lg font-bold sm:px-6"><span>{t("Left in total", "စုစုပေါင်း ကျန်ငွေ")}</span><span className="num">{money(b.usage.reduce((a, u) => a + Number(u.left), 0))}</span></p>
            </Card>
          ))}
        </div>
      )}
      {data?.results.some(past) && <button type="button" className="mt-4 font-semibold text-brand underline underline-offset-4" onClick={() => setOld(!old)}>{old ? t("Hide old versions", "အဟောင်းများ ဖျောက်ရန်") : t("Show old versions", "အဟောင်းများ ကြည့်ရန်")}</button>}
      {form && (
        <FormModal
          wide title={form.revises ? t("Revise budget", "ဘတ်ဂျက် ပြင်ဆင်ရန်") : t("New budget", "ဘတ်ဂျက်အသစ်")} initial={form} submit={["Submit for approval", "ခွင့်ပြုချက်တောင်းရန်"]} onClose={() => setForm(null)}
          fields={[
            { name: "name_my", label: ["Burmese name", "မြန်မာအမည်"], required: true }, { name: "name_en", label: ["English name", "အင်္ဂလိပ်အမည်"], required: true },
            { name: "kind", label: ["Type", "အမျိုးအစား"], type: "select", required: true, full: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })), show: () => !form.revises },
            { name: "start", label: ["From", "စတင်ရက်"], type: "date", required: true }, { name: "end", label: ["Until", "ကုန်ဆုံးရက်"], type: "date", required: true },
          ]}
          save={(v) => save("budgets", v, ["Sent to the school admin", "ကျောင်းအုပ်ထံ ပို့ပြီးပါပြီ"])}
        >
          {(v, set) => (
            <LineRows title={t("Planned money", "လျာထားငွေ")} rows={v.lines as { category: string; amount: string }[]} blank={{ category: "", amount: "" }} onChange={(lines) => set({ lines })} foot={money((v.lines as { amount: string }[]).reduce((a, l) => a + Number(l.amount), 0))}>
              {(row, change) => <><PlainSelect label={t("Category", "ခေါင်းစဉ်")} value={row.category} onChange={(category) => change({ category })} options={refs(look.expense_categories, pick)} /><NumberInput money label={t("Amount", "ပမာဏ")} value={row.amount} onChange={(amount) => change({ amount })} /></>}
            </LineRows>
          )}
        </FormModal>
      )}
    </>
  );
}
