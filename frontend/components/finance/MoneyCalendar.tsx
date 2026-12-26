"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Card } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useLang, type Text } from "@/lib/i18n";

type Day = { date: string; bills: number; due: string; received: string };
type Data = { days: Day[]; next: { date: string; bills: number; due: string } | null };
const WEEK: Text[] = [["Sun", "နွေ"], ["Mon", "လာ"], ["Tue", "ဂါ"], ["Wed", "ဟူး"], ["Thu", "တေး"], ["Fri", "ကြာ"], ["Sat", "နေ"]];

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
  const arrow = "grid size-11 place-items-center rounded-btn hover:bg-hover";
  return (
    <Card title={t("Pay-by calendar", "ပေးရမည့်ရက် ပြက္ခဒိန်")}>
      <div className="px-4 pt-1 pb-5 sm:px-5">
        {data && <p className="mb-3 rounded-btn bg-page px-4 py-2.5">{data.next ? <><small className="block text-muted">{t("Next pay-by date", "လာမည့် နောက်ဆုံးပေးရမည့်ရက်")}</small><b>{date(data.next.date)}</b> · {t(`${data.next.bills} ${data.next.bills === 1 ? "bill" : "bills"}`, `${n(data.next.bills)} စောင်`)}</> : t("No unpaid bill has a coming pay-by date.", "လာမည့်ရက်များတွင် ပေးရန်ကျန် မရှိပါ။")}</p>}
        <div className="flex items-center justify-between"><button type="button" className={arrow} onClick={() => move(-1)} aria-label={t("Previous month", "ရှေ့လ")}><ChevronLeft size={20} /></button><b aria-live="polite">{month(first)}</b><button type="button" className={arrow} onClick={() => move(1)} aria-label={t("Next month", "နောက်လ")}><ChevronRight size={20} /></button></div>
        <div className="grid grid-cols-7 text-center">
          {WEEK.map((w) => <small key={w[0]} aria-hidden className="py-1 text-muted">{tx(w)}</small>)}
          {Array.from({ length }, (_, i) => {
            const iso = `${first.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
            const due = !!days.get(iso)?.bills;
            return (
              <button
                key={iso} type="button" aria-pressed={iso === chosen} aria-label={`${date(iso)}${due ? `, ${t("bills are due", "ပေးရမည့်ရက်")}` : ""}`} onClick={() => setChosen(iso)} style={i ? undefined : { gridColumnStart: start + 1 }}
                className={`mx-auto my-0.5 grid size-10 place-items-center rounded-full ${iso === today ? "bg-brand font-bold text-on-brand" : due ? "bg-highlight font-bold text-on-highlight" : "hover:bg-hover"} ${iso === chosen ? "outline-2 outline-offset-1 outline-brand" : ""}`}
              >{digits(i + 1)}</button>
            );
          })}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 text-caption text-muted"><li className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-brand" />{t("Today", "ယနေ့")}</li><li className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-highlight" />{t("Unpaid bills due", "ပေးရန်ကျန် နောက်ဆုံးရက်")}</li></ul>
        <dl className="mt-3 border-t border-line pt-3" aria-live="polite">
          <dt className="font-bold">{date(chosen)}</dt>
          <dd className="flex justify-between gap-3"><span className="text-muted">{t("Money received", "ရရှိငွေ")}</span><b className="num">{money(day?.received ?? 0)}</b></dd>
          <dd className="flex justify-between gap-3"><span className="text-muted">{t("Unpaid and due", "ပေးရန်ကျန်")}</span><b className="num">{money(day?.due ?? 0)}</b></dd>
        </dl>
      </div>
    </Card>
  );
}
