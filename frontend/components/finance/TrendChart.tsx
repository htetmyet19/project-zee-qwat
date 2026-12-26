"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLang } from "@/lib/i18n";

export type Month = { month: string; collected: string; spent: string | null };

export function TrendChart({ data }: { data: Month[] }) {
  const { t, n, money, month } = useLang();
  const withCosts = data.some((d) => d.spent !== null);
  const rows = data.map((d) => ({ month: d.month, collected: Number(d.collected), spent: Number(d.spent ?? 0) }));
  const series = [
    { key: "collected", label: t("Fees collected", "ကောက်ခံရငွေ"), color: "var(--chart-1, var(--brand-primary))" },
    ...(withCosts ? [{ key: "spent", label: t("Expenses", "စရိတ်"), color: "var(--chart-2, var(--info))" }] : []),
  ];
  return (
    <div>
      {withCosts && (
        <ul className="mb-2 flex gap-5">
          {series.map((s) => <li key={s.key} className="flex items-center gap-2"><span className="size-3 rounded-sm" style={{ background: s.color }} />{s.label}</li>)}
        </ul>
      )}
      <div className="h-64" role="img" aria-label={t("Bar chart by month. The same numbers are in the table below.", "လအလိုက် ဘားဇယား။ ကိန်းဂဏန်းများကို အောက်ပါဇယားတွင် ကြည့်နိုင်သည်။")}>
        <ResponsiveContainer>
          <BarChart data={rows} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="month" tickFormatter={(m: string) => month(m, true)} tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={{ fill: "var(--text-secondary)", fontSize: 13 }} height={32} />
            <YAxis tickFormatter={(v: number) => (v ? t(`${v / 1e6}M`, `${n(v / 1e5)} သိန်း`) : n(0))} tickLine={false} axisLine={false} width={88} tick={{ fill: "var(--text-secondary)", fontSize: 13 }} />
            <Tooltip
              cursor={{ fill: "var(--hover-bg)" }}
              content={({ active, label, payload }) => active && payload?.length ? (
                <div className="rounded-btn border border-line bg-surface px-3 py-2 shadow-float">
                  <b>{month(String(label))}</b>
                  {payload.map((p, i) => <div key={i} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: series[i].color }} />{series[i].label}: <b className="num">{money(Number(p.value))}</b></div>)}
                </div>
              ) : null}
            />
            {series.map((s) => <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer font-semibold text-brand">{t("Show the numbers", "ကိန်းဂဏန်းများ ကြည့်ရန်")}</summary>
        <table className="table mt-1">
          <thead><tr><th>{t("Month", "လ")}</th>{series.map((s) => <th key={s.key} className="end">{s.label}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.month}><td>{month(r.month)}</td><td className="end num">{money(r.collected)}</td>{withCosts && <td className="end num">{money(r.spent)}</td>}</tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
