"use client";
import { Download, Printer } from "lucide-react";
import { Button, Card, DataTable, ErrorNote, FileButton, Loading } from "@/components/finance/ui";
import { useApi, type Params, url } from "@/lib/finance/api";
import { useLang, type Both } from "@/lib/finance/i18n";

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
          <FileButton small icon={Download} href={url(`reports/${name}`, { ...params, file: "xlsx", lang })}>Excel</FileButton>
          <Button small look="secondary" icon={Printer} onClick={() => window.print()}>{t("common.print")}</Button>
        </div>
      }
    >
      <DataTable
        rows={data.rows} keyOf={(_, i) => i} empty={t("reportView.noRecordsForTheseDates")}
        columns={data.columns.map((c, i) => ({
          label: pick(c), end: c.type === "money" || c.type === "number", cell: (row: Record<string, Cell>) => show(row[c.key], c.type),
          foot: c.key in data.totals ? money(data.totals[c.key]) : i === 0 && Object.keys(data.totals).length ? t("common.total") : undefined,
        }))}
      />
      {data.summary && <p className="flex justify-between border-t border-(--border) bg-(--brand-accent) px-6 py-3 text-(length:--font-size-section) font-bold"><span>{pick(data.summary)}</span><span className="num">{money(data.summary.amount)}</span></p>}
    </Card>
  );
}
