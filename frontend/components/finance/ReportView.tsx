"use client";
import { Download, Printer } from "lucide-react";
import { Button, Card, DataTable, ErrorNote, Loading } from "@/components/ui";
import { query, useApi, type Params } from "@/lib/api";
import { useLang, type Both } from "@/lib/i18n";

type Cell = string | number | Both | null;
type Report = {
  title: Both; columns: (Both & { key: string; type: "money" | "date" | "month" | "name" | "text" | "number" })[];
  rows: Record<string, Cell>[]; totals: Record<string, string>; summary?: Both & { amount: string };
};

/** Shows any report. The server sends the column names in both languages, so Excel and screen agree. */
export function ReportView({ name, params, title }: { name: string; params?: Params; title?: string }) {
  const { t, lang, pick, money, n, date, month } = useLang();
  const { data, error } = useApi<Report>(`reports/${name}`, params);
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  const show = (value: Cell, type: string) => {
    if (value === null || value === undefined) return "";
    if (typeof value === "object") return pick(value);
    if (type === "money") return money(value);
    if (type === "number") return n(value);
    if (type === "date") return date(String(value));
    if (type === "month") return month(String(value));
    return String(value);
  };
  return (
    <Card
      title={title ?? pick(data.title)}
      action={
        <div className="no-print flex gap-2">
          <a href={`/api/finance/reports/${name}${query({ ...params, file: "xlsx", lang })}`} className="inline-flex min-h-10 items-center gap-2 rounded-btn bg-soft px-4 font-semibold"><Download size={17} aria-hidden />Excel</a>
          <Button small look="secondary" icon={Printer} onClick={() => window.print()}>{t("Print", "ပုံနှိပ်ရန်")}</Button>
        </div>
      }
    >
      <DataTable
        rows={data.rows} keyOf={(_, i) => i} empty={t("No records for these dates", "ဒီကာလအတွက် မှတ်တမ်း မရှိပါ")}
        columns={data.columns.map((c, i) => ({
          label: pick(c), end: c.type === "money" || c.type === "number", cell: (row: Record<string, Cell>) => show(row[c.key], c.type),
          foot: c.key in data.totals ? money(data.totals[c.key]) : i === 0 && Object.keys(data.totals).length ? t("Total", "စုစုပေါင်း") : undefined,
        }))}
      />
      {data.summary && <p className="flex justify-between border-t border-line bg-soft px-6 py-3 text-lg font-extrabold"><span>{pick(data.summary)}</span><span className="num">{money(data.summary.amount)}</span></p>}
    </Card>
  );
}
