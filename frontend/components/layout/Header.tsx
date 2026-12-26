"use client";
import { ArrowRight, Bell, CircleCheck, Menu, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTasks } from "@/components/finance/tasks";
import type { Student } from "@/components/ui";
import { Avatar } from "@/components/ui/Avatar";
import { useAway } from "@/components/ui/useAway";
import { useApi, type Page } from "@/lib/api";
import { latin, useLang, type Text } from "@/lib/i18n";
import { useUser, type Role } from "@/lib/session";
import { LanguageSwitch } from "./LanguageSwitch";

/** Finance is used by the school clerk, so an account with admin rights is also shown as the clerk here. This is only the title: rights come from the role. */
const CLERK: Text = ["School clerk", "ကျောင်းစာရေး"];
const ROLES: Partial<Record<Role, Text>> = {
  admin: CLERK, manager: ["Finance manager", "ဘဏ္ဍာရေးမန်နေဂျာ"],
  accountant: CLERK, cashier: ["Cashier", "ငွေကိုင်"],
};
const PANEL = "absolute top-full z-30 mt-2 overflow-hidden rounded-card border border-line bg-surface shadow-float";

/** Finds a student from any page and opens what the family has to pay. */
function StudentSearch() {
  const { t, pick } = useLang();
  const router = useRouter();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const word = latin(text.trim());
  const box = useAway<HTMLFormElement>(open, () => setOpen(false));
  const found = useApi<Page<Student>>(word ? "students" : null, { q: word, page_size: 6 }).data?.results;
  const go = (s: Student) => { setText(""); setOpen(false); router.push(`/finance/collection?student=${s.id}`); };
  return (
    <form ref={box} role="search" className="relative min-w-0 flex-1 max-md:order-last max-md:basis-full" onSubmit={(e) => { e.preventDefault(); if (found?.length) go(found[0]); }}>
      <Search size={19} aria-hidden className="absolute start-4 top-1/2 -translate-y-1/2 text-muted" />
      <input type="search" autoComplete="off" aria-label={t("Search for a student", "ကျောင်းသား ရှာရန်")} placeholder={t("Search student name, ID or phone", "ကျောင်းသားအမည်၊ အမှတ်၊ ဖုန်း ရှာရန်")} className="w-full min-h-(--button-height) truncate rounded-btn border border-field bg-surface ps-11 pe-3" value={text} onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); }} />
      {open && word && found && (
        <ul className={`${PANEL} inset-x-0`}>
          {found.map((s) => {
            const name = t(s.name_en, s.name_my);
            return <li key={s.id}><button type="button" onClick={() => go(s)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start hover:bg-hover"><Avatar name={name} /><span className="min-w-0 flex-1"><b className="block truncate">{name}</b><small className="block truncate text-muted">{pick(s.grade)} · {t("Parent", "မိဘ")} {pick(s.guardian)}</small></span><span className="text-muted">{s.code}</span></button></li>;
          })}
          {!found.length && <li className="px-4 py-4 text-muted">{t("No student found", "ကျောင်းသား ရှာမတွေ့ပါ")}</li>}
        </ul>
      )}
    </form>
  );
}

function Alerts() {
  const { t, n } = useLang();
  const [open, setOpen] = useState(false);
  const box = useAway<HTMLDivElement>(open, () => setOpen(false));
  const { mine, tasks } = useTasks();
  const count = mine.length + tasks.length;
  const items = [
    ...(mine.length ? [{ to: "/finance#waiting", text: t(`${mine.length} ${mine.length === 1 ? "request needs" : "requests need"} your decision`, `သင်ဆုံးဖြတ်ရန် တောင်းဆိုချက် ${n(mine.length)} ခု ရှိပါတယ်`) }] : []),
    ...tasks.map((i) => ({ to: `/finance/${i.to}`, text: i.text })),
  ];
  return (
    <div ref={box} className="relative max-sm:static">
      <button type="button" aria-expanded={open} aria-label={t(`Things to do: ${count}`, `လုပ်ရန်ရှိသည်များ - ${n(count)}`)} onClick={() => setOpen(!open)} className="relative grid size-12 place-items-center rounded-btn hover:bg-hover">
        <Bell size={24} aria-hidden />{count > 0 && <span aria-hidden className="absolute end-1 top-0.5 min-w-5.5 rounded-full bg-error px-1 text-center text-caption leading-5.5 font-bold text-on-brand">{n(count)}</span>}
      </button>
      {open && (
        <div className={`${PANEL} end-0 w-90 max-sm:inset-x-3 max-sm:w-auto`}>
          <b className="block border-b border-line px-4 py-3">{t("Things to do", "လုပ်ရန်ရှိသည်များ")}</b>
          {!items.length && <p className="flex items-center gap-2 px-4 py-4 text-success"><CircleCheck size={20} aria-hidden />{t("Nothing is waiting", "စောင့်နေတာ မရှိပါ")}</p>}
          <ul className="max-h-80 overflow-y-auto">{items.map((i) => <li key={i.text}><Link href={i.to} onClick={() => setOpen(false)} className="flex min-h-13 items-center gap-3 px-4 py-2 font-semibold hover:bg-hover"><span className="flex-1">{i.text}</span><ArrowRight size={18} aria-hidden className="shrink-0 text-brand" /></Link></li>)}</ul>
        </div>
      )}
    </div>
  );
}

export function Header({ onMenu }: { onMenu: () => void }) {
  const { t, tx, pick } = useLang();
  const user = useUser();
  const name = pick(user.name);
  return (
    <div className="no-print sticky top-0 z-20 bg-page px-3 pt-3 pb-1 sm:px-5 lg:pt-4">
      <header className="relative mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 rounded-card max-sm:gap-x-1.5 bg-[var(--header)] px-3 py-2 shadow-card sm:px-5 lg:min-h-(--header-height)">
        <button type="button" onClick={onMenu} aria-label={t("Menu", "မီနူး")} className="grid size-11 shrink-0 place-items-center rounded-btn hover:bg-hover lg:hidden"><Menu size={25} aria-hidden /></button>
        {/* PageHead puts the title of the open page here. */}
        <div id="page-title" className="min-w-0 max-md:flex-1 md:me-3" />
        <StudentSearch />
        <Alerts />
        <LanguageSwitch compact />
        <div className="flex items-center gap-3 max-sm:hidden">
          <Avatar strong name={name} />
          <div className="leading-snug max-xl:hidden"><b className="block whitespace-nowrap">{name}</b><small className="text-muted">{tx(ROLES[user.role] ?? ["", ""])}</small></div>
        </div>
      </header>
    </div>
  );
}
