"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Card, ErrorNote, Facts, PageHead, TextInput } from "@/components/finance/ui";
import { Avatar } from "@/components/finance/ui/Avatar";
import { Label } from "@/components/ui/label";
import { useAction } from "@/lib/finance/api";
import { useLang, type Text } from "@/lib/finance/i18n";
import { DECIDERS, EVERYONE, OFFICE, type Position } from "@/lib/finance/positions";
import { POSITION_NAMES, useUser } from "@/lib/finance/session";

/** The same rights as in docs/finance.md. The server decides; this only explains. */
const RIGHTS: { text: Text; roles: Position[] }[] = [
  { text: "profile.takePaymentsAndPrintReceipts", roles: EVERYONE },
  { text: "profile.askForRefundsAndExpenses", roles: EVERYONE },
  { text: "profile.sendBillsPrepareSalariesAndBudgets", roles: OFFICE },
  { text: "profile.approveRequestsFromOtherPeople", roles: DECIDERS },
];

const NEW_LENGTH = 8;
const schema = z.object({
  current: z.string().min(1, { error: "ui.fillInThisField" }),
  new: z.string().min(1, { error: "ui.fillInThisField" }).min(NEW_LENGTH, { error: "profile.atLeast8LettersOrNumbers" }),
});
type Passwords = z.infer<typeof schema>;

function PasswordForm() {
  const { t } = useLang();
  const { save } = useAction();
  const [show, setShow] = useState(false);
  const [refused, setRefused] = useState<unknown>(null);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Passwords>({ resolver: zodResolver(schema), defaultValues: { current: "", new: "" } });
  const submit = handleSubmit(async (values) => {
    setRefused(null);
    try {
      await save("password", values, "profile.yourPasswordIsChanged");
      reset();
      setShow(false);
    } catch (e) {
      setRefused(e);
    }
  });
  const input = (name: keyof Passwords, label: string, auto: string, hint?: string) => {
    const problem = errors[name]?.message;
    return (
      <div className="space-y-(--space-1)">
        <Label htmlFor={name} className="text-(length:--font-size-body) font-semibold">{label}</Label>
        <TextInput id={name} type={show ? "text" : "password"} autoComplete={auto} aria-invalid={!!problem} aria-describedby={problem || hint ? `${name}-note` : undefined} {...register(name)} />
        {problem ? <p id={`${name}-note`} className="font-medium text-(--error)">{t(problem)}</p> : hint && <small id={`${name}-note`} className="block text-(--text-secondary)">{hint}</small>}
      </div>
    );
  };
  return (
    <form noValidate onSubmit={submit} className="space-y-(--space-4)">
      {input("current", t("profile.presentPassword"), "current-password")}
      {input("new", t("profile.newPassword"), "new-password", t("profile.atLeast8LettersOrNumbers"))}
      <label className="flex min-h-(--button-height) w-fit cursor-pointer items-center gap-3"><input type="checkbox" className="size-5 accent-(--brand-primary)" checked={show} onChange={(e) => setShow(e.target.checked)} />{t("profile.showThePasswords")}</label>
      <ErrorNote error={refused} />
      <Button type="submit" busy={isSubmitting}>{t("profile.changePassword")}</Button>
    </form>
  );
}

export default function Profile() {
  const { t, tx, pick } = useLang();
  const user = useUser();
  const { name } = user;
  return (
    <>
      <PageHead title={t("profile.myProfile")} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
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
        <Card title={t("profile.changePassword")}><div className="px-6 pb-6"><PasswordForm /></div></Card>
      </div>
    </>
  );
}
