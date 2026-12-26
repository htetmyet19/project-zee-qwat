"use client";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { LineRows, PlainSelect } from "@/components/finance/LineRows";
import { Button, Card, EmptyState, ErrorNote, FormModal, Loading, NumberInput, PageHead, refs, type Values } from "@/components/finance/ui";
import { useAction, useApi, useLookups, type Page } from "@/lib/finance/api";
import { useLang, type Ref, type Text } from "@/lib/finance/i18n";

type Budget = Approvable & {
  name_en: string; name_my: string; kind: string; start: string; end: string; revises: Ref | null;
  lines: { category: Ref; amount: string }[]; usage: { category: Ref; amount: number; paid: number; committed: number; left: number }[];
};
const KINDS: Record<string, Text> = { annual: "budgets.wholeYear", term: "budgets.oneTerm", event: "common.event" };

export default function Budgets() {
  const { t, tx, pick, money, date, both } = useLang();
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
      <PageHead title={t("common.budget")} sub={t("budgets.howMuchYouPlannedToSpend")}>
        <Button icon={Plus} onClick={() => setForm({ kind: "annual", lines: [{ category: "", amount: "" }] })}>{t("budgets.newBudget")}</Button>
      </PageHead>
      {error ? <ErrorNote error={error} /> : !shown ? <Loading /> : !shown.length ? <Card><EmptyState>{t("budgets.noBudgetYet")}</EmptyState></Card> : (
        <div className="space-y-6">
          {shown.map((b) => (
            <Card key={b.id} title={<>{both(b.name_en, b.name_my)}<small className="block font-normal text-(--text-secondary)">{tx(KINDS[b.kind])} · {date(b.start)} – {date(b.end)}</small></>}
              action={<><ApprovalCell item={b} what={<b>{t("common.budget")}: {both(b.name_en, b.name_my)}</b>} />{b.status === "approved" && <Button small look="outline" icon={Pencil} onClick={() => revise(b)}>{t("common.change")}</Button>}</>}>
              <ul className="divide-y divide-(--border)">
                {b.usage.map((u) => {
                  const used = u.amount - u.left;
                  const part = u.amount ? used / u.amount : used ? 2 : 0;
                  return (
                    <li key={u.category.id} className="px-6 py-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4"><b>{pick(u.category)}</b><b className={`num ${u.left < 0 ? "text-(--error)" : "text-(--success)"}`}>{u.left < 0 ? t("budgets.tooMuch", { leftMoney: money(-u.left) }) : t("budgets.left", { leftMoney: money(u.left) })}</b></div>
                      <div className="my-2 h-3 overflow-hidden rounded-full bg-(--brand-accent)"><div className={`h-full rounded-full ${part > 1 ? "bg-(--error)" : "bg-(--brand-primary)"}`} style={{ width: `${Math.min(part, 1) * 100}%` }} /></div>
                      <small className="text-(--text-secondary)">{t("budgets.usedOf", { usedMoney: money(used), amountMoney: money(u.amount) })}{Number(u.committed) > 0 && t("budgets.approvedButNotPaidYet", { committedMoney: money(u.committed) })}</small>
                    </li>
                  );
                })}
              </ul>
              <p className="flex flex-wrap justify-between gap-x-4 border-t border-(--border) bg-(--brand-accent) px-6 py-4 text-(length:--font-size-section) font-bold sm:px-6"><span>{t("budgets.leftInTotal")}</span><span className="num">{money(b.usage.reduce((a, u) => a + Number(u.left), 0))}</span></p>
            </Card>
          ))}
        </div>
      )}
      {data?.results.some(past) && <button type="button" className="mt-4 font-semibold text-(--brand-primary) underline underline-offset-4" onClick={() => setOld(!old)}>{old ? t("budgets.hideOldVersions") : t("budgets.showOldVersions")}</button>}
      {form && (
        <FormModal
          wide title={form.revises ? t("budgets.reviseBudget") : t("budgets.newBudget")} initial={form} submit={"common.submitForApproval"} onClose={() => setForm(null)}
          fields={[
            { name: "name_my", label: "common.burmeseName", required: true }, { name: "name_en", label: "common.englishName", required: true },
            { name: "kind", label: "common.type", type: "select", required: true, full: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text) })), show: () => !form.revises },
            { name: "start", label: "common.from", type: "date", required: true }, { name: "end", label: "common.until", type: "date", required: true },
          ]}
          save={(v) => save("budgets", v, "common.sentToTheSchoolAdmin")}
        >
          {(v, set) => (
            <LineRows title={t("budgets.plannedMoney")} rows={v.lines as { category: string; amount: string }[]} blank={{ category: "", amount: "" }} onChange={(lines) => set({ lines })} foot={money((v.lines as { amount: string }[]).reduce((a, l) => a + Number(l.amount), 0))}>
              {(row, change) => <><PlainSelect label={t("budgets.category")} value={row.category} onChange={(category) => change({ category })} options={refs(look.expense_categories, pick)} /><NumberInput money label={t("common.amount")} value={row.amount} onChange={(amount) => change({ amount })} /></>}
            </LineRows>
          )}
        </FormModal>
      )}
    </>
  );
}
