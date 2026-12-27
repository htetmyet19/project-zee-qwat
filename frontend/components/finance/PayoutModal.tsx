"use client";
import { FormModal, type Field } from "@/components/finance/ui";
import { accountOptions } from "./accounts";
import { useAction, useLookups } from "@/lib/finance/api";
import { today, useLang, type Text } from "@/lib/finance/i18n";

/** Pays out an approved item (expense, refund, advance or payroll) from a cash, bank or wallet account. */
export function PayoutModal({ title, path, amount, onClose, reference = true, evidence, done = "payoutModal.paid" }: {
  title: string; path: string; amount: string | number; onClose: () => void; reference?: boolean; evidence?: boolean; done?: Text;
}) {
  const { money, pick } = useLang();
  const { save } = useAction();
  const accounts = useLookups().money_accounts.filter((a) => a.is_active);
  const fields: Field[] = [
    { name: "account", label: "payoutModal.payFrom", type: "choice", required: true, options: accountOptions(accounts, pick) },
    { name: "date", label: "payoutModal.paymentDate", type: "date", required: true, max: today(), full: true },
  ];
  if (reference) fields.push({ name: "reference", label: "common.transferNumber", more: true });
  if (evidence) fields.push({ name: "evidence", label: "payoutModal.signedSlipOrTransferPicture", type: "file", more: true });
  return (
    <FormModal title={`${title}: ${money(amount)}`} fields={fields} initial={{ date: today() }} submit={"payoutModal.pay"} save={(v) => save(path, v, done)} onClose={onClose} />
  );
}
