"use client";
import { ChevronLeft, ChevronRight, FileSpreadsheet, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useApi, type Page, type Params, url } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileButton } from "./Button";
import { TextInput } from "./TextInput";
import { EmptyState, ErrorNote, Loading } from "./Feedback";

export type Column<T> = { label: string; cell: (row: T) => ReactNode; end?: boolean; foot?: ReactNode };
type TableProps<T> = { columns: Column<T>[]; rows: T[]; keyOf?: (row: T, index: number) => string | number; onRow?: (row: T) => void; empty?: ReactNode };

export function DataTable<T>({ columns, rows, keyOf, onRow, empty }: TableProps<T>) {
  const { t } = useLang();
  if (!rows.length) return <EmptyState>{empty ?? t("ui.nothingHereYet")}</EmptyState>;
  return (
          <Table className="fin-table cards">
        <TableHeader><TableRow>{columns.map((c, i) => <TableHead key={i} scope="col" className={c.end ? "end" : ""}>{c.label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow
              key={keyOf ? keyOf(row, index) : (row as { id: number }).id}
              className={onRow ? "cursor-pointer" : "hover:bg-transparent"}
              onClick={onRow && ((e) => { const on = e.target as Element; if (e.currentTarget.contains(on) && !on.closest("button,a,input")) onRow(row); })}
            >
              {columns.map((c, i) => {
                const content = c.cell(row);
                return <TableCell key={i} data-label={c.label} className={c.end ? "end num" : ""}>{content || content === 0 ? <div>{content}</div> : null}</TableCell>;
              })}
            </TableRow>
          ))}
        </TableBody>
        {columns.some((c) => c.foot !== undefined) && (
          <TableFooter><TableRow>{columns.map((c, i) => <TableCell key={i} data-label={c.foot === undefined ? undefined : c.label} className={c.end ? "end num" : ""}>{c.foot}</TableCell>)}</TableRow></TableFooter>
        )}
      </Table>
  );
}

export function SearchBar({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="relative min-w-52 flex-1 sm:max-w-sm">
      <Search size={18} aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-(--text-secondary)" />
      <TextInput type="search" aria-label={label} placeholder={label} className="ps-10" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Pagination({ page, count, size, onChange }: { page: number; count: number; size: number; onChange: (page: number) => void }) {
  const { t, n } = useLang();
  const pages = Math.ceil(count / size);
  if (pages < 2) return null;
  const button = "grid size-(--button-height) place-items-center rounded-(--button-radius) hover:bg-(--hover-bg) disabled:opacity-40";
  return (
    <nav aria-label={t("ui.pages")} className="ms-auto flex items-center justify-end gap-2 px-4 py-2">
      <span className="text-(--text-secondary)">{t("ui.pageOf", { page: n(page), pages: n(pages) })}</span>
      <button type="button" className={button} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label={t("ui.previousPage")}><ChevronLeft size={20} /></button>
      <button type="button" className={button} disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label={t("ui.nextPage")}><ChevronRight size={20} /></button>
    </nav>
  );
}

/** Lists that the server can also give as an Excel file. */
const IN_EXCEL = ["students", "invoices", "payments", "concessions", "corrections", "expenses", "suppliers", "salaries", "payroll", "journals"];

/** A table that loads its own pages from a list endpoint. */
export function PagedTable<T extends { id: number }>({ path, params, ...table }: Omit<TableProps<T>, "rows"> & { path: string; params?: Params }) {
  const { t, lang } = useLang();
  const key = JSON.stringify(params);
  // Another search or filter starts at its first page.
  const [at, setAt] = useState({ key, page: 1 });
  const page = at.key === key ? at.page : 1;
  const { data, error } = useApi<Page<T>>(path, { ...params, page }, true);
  if (error) return <div className="p-4"><ErrorNote error={error} /></div>;
  if (!data) return <Loading />;
  return (
    <>
      <DataTable {...table} rows={data.results} />
      <div className="no-print flex flex-wrap items-center border-t border-(--border) empty:hidden">
        {IN_EXCEL.includes(path) && data.count > 0 && <FileButton small look="outline" icon={FileSpreadsheet} href={url(`${path}`, { ...params, file: "xlsx", lang })} className="m-(--space-2) sm:ms-(--space-3)">{t("ui.openThisListInExcel")}</FileButton>}
        <Pagination page={page} count={data.count} size={20} onChange={(next) => setAt({ key, page: next })} />
      </div>
    </>
  );
}
