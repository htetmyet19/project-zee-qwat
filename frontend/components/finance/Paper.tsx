"use client";
import { useEffect, type ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { useLang, today } from "@/lib/finance/i18n";
import { useUser } from "@/lib/finance/session";

type PaperProps = { title: string; number?: string; badge?: ReactNode; children: ReactNode; breakAfter?: boolean; /** Name of the saved PDF file. */ file: string };

/** One A4 page with the school's letterhead. Invoice, receipt and payslip all use it. */
export function Paper({ title, number, badge, children, breakAfter, file }: PaperProps) {
  const { t, pick, date } = useLang();
  const { school } = useUser();
  useEffect(() => { document.title = file; }, [file]);
  return (
    <article className={`paper mx-auto mb-6 flex flex-col bg-(--surface) shadow-sm print:mb-0 print:shadow-none ${breakAfter ? "print:break-after-page" : ""}`}>
      <header className="flex items-start justify-between gap-8 border-b-4 border-(--brand-primary) pb-5">
        <div className="flex items-start gap-3.5">
          <span className="grid size-14 shrink-0 place-items-center rounded-(--button-radius) bg-(--brand-primary) text-(--on-primary)"><Logo decorative height={29} className="text-(--on-primary)" /></span>
          <div><b className="block text-[19px] leading-snug">{pick(school?.name)}</b><p className="text-(--text-secondary)">{pick(school?.address)}</p>{school?.phone && <p className="text-(--text-secondary)">{t("common.phone")} {school.phone}</p>}</div>
        </div>
        <div className="shrink-0 text-end"><h1 className="text-[27px] font-extrabold text-(--brand-primary)">{title}</h1>{number && <p className="num text-base font-bold">{number}</p>}{badge && <div className="mt-1.5">{badge}</div>}</div>
      </header>
      <div className="flex flex-1 flex-col gap-6 pt-6">{children}</div>
      <footer className="mt-8 flex justify-between gap-6 border-t border-(--border) pt-2.5 text-[12px] text-(--text-secondary)"><span>{pick(school?.name)}{number && ` · ${number}`}</span><span>{t("paper.printedOn")} {date(today())}</span></footer>
    </article>
  );
}

/** Two or three blocks of facts beside each other. Empty values are left out. */
export function Blocks({ items }: { items: { title: string; lead?: ReactNode; rows: [string, ReactNode][] }[] }) {
  return (
    <div className="grid grid-cols-2 gap-10">
      {items.map((b) => (
        <section key={b.title}>
          <h2 className="mb-1.5 text-[13px] font-bold text-(--brand-primary)">{b.title}</h2>
          {b.lead && <p className="text-[17px] font-bold">{b.lead}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-0.5">{b.rows.filter(([, v]) => v).map(([label, value]) => <div key={label} className="contents"><dt className="text-(--text-secondary)">{label}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>
        </section>
      ))}
    </div>
  );
}

export type PaperColumn<T> = { label: string; cell: (row: T, index: number) => ReactNode; end?: boolean; narrow?: boolean };
export function PaperTable<T>({ rows, columns }: { rows: T[]; columns: PaperColumn<T>[] }) {
  return (
    <table className="paper-table">
      <thead><tr>{columns.map((c) => <th key={c.label} scope="col" className={`${c.end ? "end" : ""} ${c.narrow ? "w-12" : ""}`}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{columns.map((c) => <td key={c.label} className={c.end ? "end num" : ""}>{c.cell(row, i)}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Sums on the right, with the most important amount in a solid bar. */
export function Totals({ rows, label, amount }: { rows: [string, string][]; label: string; amount: string }) {
  return (
    <div className="ms-auto w-full max-w-[320px] break-inside-avoid">
      {rows.map(([name, value]) => <p key={name} className="flex justify-between gap-4 px-4 py-1"><span className="text-(--text-secondary)">{name}</span><span className="num font-semibold">{value}</span></p>)}
      <p className="mt-1.5 flex items-center justify-between gap-4 rounded-(--button-radius) bg-(--brand-primary) px-4 py-3 text-[18px] font-extrabold text-(--on-primary)"><span>{label}</span><span className="num">{amount}</span></p>
    </div>
  );
}

export const Signatures = ({ people }: { people: [role: string, name?: string][] }) => (
  <div className="mt-auto flex break-inside-avoid justify-between gap-16 pt-16">
    {people.map(([role, name]) => <p key={role} className="flex-1 border-t border-(--text-primary) pt-1.5 text-center"><span className="text-(--text-secondary)">{role}</span>{name && <b className="block">{name}</b>}</p>)}
  </div>
);
