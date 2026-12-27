"use client";
import { Check, X } from "lucide-react";
import { Card, Facts, PageHead } from "@/components/finance/ui";
import { Avatar } from "@/components/finance/ui/Avatar";
import { useLang, type Text } from "@/lib/finance/i18n";
import { DECIDERS, EVERYONE, OFFICE, type Position } from "@/lib/finance/positions";
import { POSITION_NAMES, useUser } from "@/lib/finance/session";

/** The same rights as in docs/finance.md. The server decides; this only explains. */
const RIGHTS: { text: Text; roles: Position[] }[] = [
  { text: "profile.takePaymentsAndPrintReceipts", roles: EVERYONE },
  { text: "profile.recordExpensesAndCountTheCash", roles: EVERYONE },
  { text: "profile.sendBillsFeePricesAndDiscounts", roles: OFFICE },
  { text: "profile.prepareBudgetsAndAccountRecords", roles: OFFICE },
  { text: "profile.approveRequestsFromOtherPeople", roles: DECIDERS },
];

export default function Profile() {
  const { t, tx, pick } = useLang();
  const user = useUser();
  const { name } = user;
  return (
    <>
      <PageHead title={t("profile.myProfile")} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card pad>
          <div className="mb-4 flex items-center gap-4">
            <Avatar strong name={name} />
            <div><h2 className="text-(length:--font-size-section) font-bold">{name}</h2><p className="text-(--text-secondary)">{tx(POSITION_NAMES[user.position])}</p></div>
          </div>
          <Facts items={[
            [t("profile.emailForSigningIn"), user.email],
            [t("profile.school"), pick(user.school.name)],
          ]} />
          <small className="mt-4 block text-(--text-secondary)">{t("profile.isSomethingWrongHereAskThe")}</small>
        </Card>
        <Card title={t("profile.whatYouCanDo")}>
          <ul className="space-y-3 px-6 pb-6">
            {RIGHTS.map(({ text, roles }) => {
              const yes = user.can(roles), Icon = yes ? Check : X;
              return <li key={String(text)} className={`flex gap-3 ${yes ? "" : "text-(--text-secondary)"}`}><Icon size={20} aria-hidden className={`mt-1 shrink-0 ${yes ? "text-(--success)" : ""}`} /><span>{tx(text)}{!yes && ` (${t("profile.notWithThisAccount")})`}</span></li>;
            })}
          </ul>
        </Card>
      </div>
    </>
  );
}
