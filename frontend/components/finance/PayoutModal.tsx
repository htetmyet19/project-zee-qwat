"use client";
import { FormModal, type Field } from "@/components/ui";
import { accountOptions } from "./accounts";
import { useAction, useLookups } from "@/lib/api";
import { today, useLang, type Text } from "@/lib/i18n";

/** Pays out an approved item (expense, refund, advance or payroll) from a cash, bank or wallet account. */
export function PayoutModal({ title, path, amount, onClose, reference = true, evidence, done = ["Paid", "ပေးချေပြီးပါပြီ"] }: {
  title: string; path: string; amount: string | number; onClose: () => void; reference?: boolean; evidence?: boolean; done?: Text;
}) {
  const { money, pick } = useLang();
  const { save } = useAction();
  const accounts = useLookups().money_accounts.filter((a) => a.is_active);
  const fields: Field[] = [
    { name: "account", label: ["Pay from", "ပေးချေမည့်စာရင်း"], type: "choice", required: true, options: accountOptions(accounts, pick) },
    { name: "date", label: ["Payment date", "ပေးချေသည့်ရက်"], type: "date", required: true, max: today(), full: true },
  ];
  if (reference) fields.push({ name: "reference", label: ["Transfer number", "ငွေလွှဲအမှတ်စဉ်"], more: true });
  if (evidence) fields.push({ name: "evidence", label: ["Signed slip or transfer picture", "လက်မှတ်ထိုးစာရွက် သို့မဟုတ် ငွေလွှဲပုံ"], type: "file", more: true });
  return (
    <FormModal title={`${title}: ${money(amount)}`} fields={fields} initial={{ date: today() }} submit={["Pay", "ပေးချေမည်"]} save={(v) => save(path, v, done)} onClose={onClose} />
  );
}
