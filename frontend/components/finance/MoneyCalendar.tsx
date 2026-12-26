"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Card } from "@/components/finance/ui";
import { useApi } from "@/lib/finance/api";
import { useLang, type Text } from "@/lib/finance/i18n";

type Day = { date: string; bills: number; due: string; received: string };
type Data = { days: Day[]; next: { date: string; bills: number; due: string } | null };
const WEEK: Text[] = ["moneyCalendar.sun", "moneyCalendar.mon", "moneyCalendar.tue", "moneyCalendar.wed", "moneyCalendar.thu", "moneyCalendar.fri", "moneyCalendar.sat"];

/** Shows on which days unpaid bills are due. Press a day to see the money of that day. */
export function MoneyCalendar({ today }: { today: string }) {
  const { t, tx, n, digits, money, date, month } = useLang();
  const [first, setFirst] = useState(`${today.slice(0, 8)}01`);
  const [chosen, setChosen] = useState(today);
  const data = useApi<Data>("calendar", { month: first }, true).data;
  const [year, mon] = first.split("-").map(Number);
  const start = new Date(Date.UTC(year, mon - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const move = (by: number) => {
    const to = new Date(Date.UTC(year, mon - 1 + by, 1)).toISOString().slice(0, 10);
    setFirst(to); setChosen(to.slice(0, 7) === today.slice(0, 7) ? today : to);
  };
  const days = new Map(data?.days.map((d) => [d.date, d]));
  const day = days.get(chosen);
  const arrow = "grid size-(--button-height) place-items-center rounded-(--button-radius) hover:bg-(--hover-bg)";
  return (
    <Card title={t("moneyCalendar.payByCalendar")}>
      <div className="px-4 pt-1 pb-6 sm:px-6">
        {data && <p className="mb-3 rounded-(--button-radius) bg-(--background) px-4 py-2">{data.next ? <><small className="block text-(--text-secondary)">{t("moneyCalendar.nextPayByDate")}</small><b>{date(data.next.date)}</b> · {t("moneyCalendar.bills", { bills: n(data.next.bills) })}</> : t("moneyCalendar.noUnpaidBillHasAComing")}</p>}
        <div className="flex items-center justify-between"><button type="button" className={arrow} onClick={() => move(-1)} aria-label={t("moneyCalendar.previousMonth")}><ChevronLeft size={20} /></button><b aria-live="polite">{month(first)}</b><button type="button" className={arrow} onClick={() => move(1)} aria-label={t("moneyCalendar.nextMonth")}><ChevronRight size={20} /></button></div>
        <div className="grid grid-cols-7 text-center">
          {WEEK.map((w) => <small key={String(w)} aria-hidden className="py-1 text-(--text-secondary)">{tx(w)}</small>)}
          {Array.from({ length }, (_, i) => {
            const iso = `${first.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
            const due = !!days.get(iso)?.bills;
            return (
              <button
                key={iso} type="button" aria-pressed={iso === chosen} aria-label={`${date(iso)}${due ? `, ${t("moneyCalendar.billsAreDue")}` : ""}`} onClick={() => setChosen(iso)} style={i ? undefined : { gridColumnStart: start + 1 }}
                className={`mx-auto my-1 grid size-10 place-items-center rounded-full ${iso === today ? "bg-(--brand-primary) font-bold text-(--on-primary)" : due ? "bg-(--highlight) font-bold text-(--on-highlight)" : "hover:bg-(--hover-bg)"} ${iso === chosen ? "outline-2 outline-offset-1 outline-(color:--brand-primary)" : ""}`}
              >{digits(i + 1)}</button>
            );
          })}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 text-(length:--font-size-caption) text-(--text-secondary)"><li className="flex items-center gap-2"><span className="size-3 rounded-full bg-(--brand-primary)" />{t("moneyCalendar.today")}</li><li className="flex items-center gap-2"><span className="size-3 rounded-full bg-(--highlight)" />{t("moneyCalendar.unpaidBillsDue")}</li></ul>
        <dl className="mt-3 border-t border-(--border) pt-3" aria-live="polite">
          <dt className="font-bold">{date(chosen)}</dt>
          <dd className="flex justify-between gap-3"><span className="text-(--text-secondary)">{t("moneyCalendar.moneyReceived")}</span><b className="num">{money(day?.received ?? 0)}</b></dd>
          <dd className="flex justify-between gap-3"><span className="text-(--text-secondary)">{t("moneyCalendar.unpaidAndDue")}</span><b className="num">{money(day?.due ?? 0)}</b></dd>
        </dl>
      </div>
    </Card>
  );
}
