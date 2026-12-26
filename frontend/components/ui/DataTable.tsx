"use client";
import { ChevronLeft, ChevronRight, FileSpreadsheet, Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { query, useApi, type Page, type Params } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { EmptyState, ErrorNote, Loading } from "./Feedback";

export type Column<T> = { label: string; cell: (row: T) => ReactNode; end?: boolean; foot?: ReactNode };
type TableProps<T> = { columns: Column<T>[]; rows: T[]; keyOf?: (row: T, index: number) => string | number; onRow?: (row: T) => void; empty?: ReactNode };

export function DataTable<T>({ columns, rows, keyOf, onRow, empty }: TableProps<T>) {
  const { t } = useLang();
  if (!rows.length) return <EmptyState>{empty ?? t("Nothing here yet", "ဘာမှ မရှိသေးပါ")}</EmptyState>;
  return (
    <div className="overflow-x-auto">
      <table className="table cards">
        <thead><tr>{columns.map((c, i) => <th key={i} scope="col" className={c.end ? "end" : ""}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={keyOf ? keyOf(row, index) : (row as { id: number }).id}
              className={onRow ? "click cursor-pointer" : ""}
              onClick={onRow && ((e) => { if (!(e.target as Element).closest("button,a,input,dialog")) onRow(row); })}
            >
              {columns.map((c, i) => {
                const content = c.cell(row);
                return <td key={i} data-label={c.label} className={c.end ? "end num" : ""}>{content || content === 0 ? <div>{content}</div> : null}</td>;
              })}
            </tr>
          ))}
        </tbody>
        {columns.some((c) => c.foot !== undefined) && (
          <tfoot><tr>{columns.map((c, i) => <td key={i} data-label={c.foot === undefined ? undefined : c.label} className={c.end ? "end num" : ""}>{c.foot}</td>)}</tr></tfoot>
        )}
      </table>
    </div>
  );
}

export function SearchBar({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="relative min-w-52 flex-1 sm:max-w-sm">
      <Search size={18} aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
      <input type="search" aria-label={label} placeholder={label} className="field ps-10" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Pagination({ page, count, size, onChange }: { page: number; count: number; size: number; onChange: (page: number) => void }) {
  const { t, n } = useLang();
  const pages = Math.ceil(count / size);
  if (pages < 2) return null;
  const button = "grid size-12 place-items-center rounded-btn hover:bg-hover disabled:opacity-40";
  return (
    <nav aria-label={t("Pages", "စာမျက်နှာများ")} className="ms-auto flex items-center justify-end gap-2 px-4 py-2">
      <span className="text-muted">{t(`Page ${page} of ${pages}`, `စာမျက်နှာ ${n(page)} / ${n(pages)}`)}</span>
      <button type="button" className={button} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label={t("Previous page", "ရှေ့စာမျက်နှာ")}><ChevronLeft size={20} /></button>
      <button type="button" className={button} disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label={t("Next page", "နောက်စာမျက်နှာ")}><ChevronRight size={20} /></button>
    </nav>
  );
}

/** Lists that the server can also give as an Excel file. */
const IN_EXCEL = ["students", "invoices", "payments", "concessions", "corrections", "expenses", "suppliers", "salaries", "payroll", "journals"];

/** A table that loads its own pages from a list endpoint. */
export function PagedTable<T extends { id: number }>({ path, params, ...table }: Omit<TableProps<T>, "rows"> & { path: string; params?: Params }) {
  const [page, setPage] = useState(1);
  const { t, lang } = useLang();
  const key = JSON.stringify(params);
  useEffect(() => setPage(1), [key]);
  const { data, error } = useApi<Page<T>>(path, { ...params, page }, true);
  if (error) return <div className="p-4"><ErrorNote error={error} /></div>;
  if (!data) return <Loading />;
  return (
    <>
      <DataTable {...table} rows={data.results} />
      <div className="no-print flex flex-wrap items-center border-t border-line empty:hidden">
        {IN_EXCEL.includes(path) && data.count > 0 && <a href={`/api/finance/${path}${query({ ...params, file: "xlsx", lang })}`} className="m-2 inline-flex min-h-(--button-height) items-center gap-2 rounded-btn px-3 font-semibold text-brand hover:bg-hover sm:ms-3"><FileSpreadsheet size={19} aria-hidden />{t("Open this list in Excel", "ဒီစာရင်းကို Excel ဖြင့် ဖွင့်ရန်")}</a>}
        <Pagination page={page} count={data.count} size={20} onChange={setPage} />
      </div>
    </>
  );
}
