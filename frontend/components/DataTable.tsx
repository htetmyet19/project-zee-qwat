"use client";

// Shared data table. Columns say how to render each cell; the table scrolls
// sideways inside its own box on narrow screens, so the page never does.
//
// Clickable rows (onRowClick) are also reachable by keyboard: Tab to a row,
// Enter to open it. Give each row ONE keyboard way in: either the focusable
// row (onRowClick alone), or a real <Link> in a cell. If a row leads to a page
// and you render a link (so it can open in a new tab), keep onRowClick for
// mouse users but pass `rowFocusable={false}`, so keyboard users don't hit
// every row twice (row, then link).

import type { KeyboardEvent, ReactNode } from "react";

import { Loading } from "@/components/Loading";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface DataTableColumn<T> {
  key: string;
  /** Translated column heading. */
  header: string;
  cell: (row: T) => ReactNode;
  /** Extra classes for this column's cells, e.g. "text-right" or "min-w-48". */
  className?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  /** First load: shows a spinner instead of rows. */
  isLoading: boolean;
  /** Shown in place of the rows when there are none (e.g. an EmptyState). */
  empty: ReactNode;
  onRowClick?: (row: T) => void;
  /**
   * With onRowClick: make the row a tab stop that opens on Enter (default).
   * Pass false when a link in one of the cells already opens the row.
   */
  rowFocusable?: boolean;
  /** Stable React key per row; defaults to `row.id`, then the row index. */
  rowKey?: (row: T, index: number) => string | number;
  /** Translated table name for screen readers. */
  caption?: string;
  className?: string;
}

function defaultRowKey<T>(row: T, index: number): string | number {
  const id = (row as { id?: unknown }).id;
  return typeof id === "string" || typeof id === "number" ? id : index;
}

export function DataTable<T>({
  columns,
  rows,
  isLoading,
  empty,
  onRowClick,
  rowFocusable = true,
  rowKey = defaultRowKey,
  caption,
  className,
}: DataTableProps<T>) {
  function onRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, row: T) {
    // Only when the row itself has focus, not a link or button inside it.
    if (event.target === event.currentTarget && event.key === "Enter") {
      event.preventDefault();
      onRowClick?.(row);
    }
  }

  return (
    <div
      aria-busy={isLoading || undefined}
      className={cn("min-w-0 overflow-hidden rounded-(--card-radius) border bg-card", className)}
    >
      <Table>
        {caption && <TableCaption className="sr-only">{caption}</TableCaption>}
        <TableHeader className="bg-(--neutral-bg)">
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.key}
                scope="col"
                className={cn("h-11 px-(--space-4) text-muted-foreground", column.className)}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columns.length} className="p-0">
                <Loading />
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columns.length} className="p-0 whitespace-normal">
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row, index) => (
              <TableRow
                key={rowKey(row, index)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick && rowFocusable ? (event) => onRowKeyDown(event, row) : undefined}
                tabIndex={onRowClick && rowFocusable ? 0 : undefined}
                className={cn(
                  onRowClick &&
                    "cursor-pointer outline-none hover:bg-(--hover-bg) focus-visible:bg-(--hover-bg) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                )}
              >
                {columns.map((column) => (
                  <TableCell key={column.key} className={cn("h-12 px-(--space-4)", column.className)}>
                    {column.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
