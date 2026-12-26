"use client";
import { BookOpen, Calculator, ChartColumn, Clock, FileSpreadsheet, HandCoins, LayoutDashboard, LogOut, type LucideIcon, Percent, PiggyBank, ReceiptText, RotateCcw, Settings, ShoppingCart, Tags, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang, type Text } from "@/lib/i18n";
import { FINANCE_ROLES, OFFICE, useUser, type Role } from "@/lib/session";
import { Owl } from "./Owl";

type Item = { path: string; label: Text; icon: LucideIcon; roles: Role[] };
/** Three groups with a thin line between them: student fees, spending, and money records. */
const SECTIONS: Item[][] = [
  [
    { path: "", label: ["Dashboard", "ပင်မစာမျက်နှာ"], icon: LayoutDashboard, roles: FINANCE_ROLES },
    { path: "/collection", label: ["Take a payment", "ငွေလက်ခံရန်"], icon: HandCoins, roles: FINANCE_ROLES },
    { path: "/outstanding", label: ["Who still owes", "ပေးရန်ကျန်သူများ"], icon: Clock, roles: FINANCE_ROLES },
    { path: "/billing", label: ["Bills", "ငွေတောင်းခံလွှာများ"], icon: ReceiptText, roles: FINANCE_ROLES },
    { path: "/concessions", label: ["Discounts", "လျှော့ငွေများ"], icon: Percent, roles: OFFICE },
    { path: "/refunds", label: ["Refunds and mistakes", "ငွေပြန်အမ်း၊ အမှားပြင်"], icon: RotateCcw, roles: FINANCE_ROLES },
    { path: "/fees", label: ["Fee prices", "ကြေးနှုန်းများ"], icon: Tags, roles: FINANCE_ROLES },
  ],
  [
    { path: "/expenses", label: ["Expenses", "စရိတ်များ"], icon: ShoppingCart, roles: FINANCE_ROLES },
    { path: "/payroll", label: ["Salaries", "ဝန်ထမ်းလစာ"], icon: Wallet, roles: OFFICE },
    { path: "/budgets", label: ["Budget", "ဘတ်ဂျက်"], icon: PiggyBank, roles: OFFICE },
  ],
  [
    { path: "/reconciliation", label: ["Count the money", "ငွေရေတွက် စစ်ဆေးရန်"], icon: Calculator, roles: FINANCE_ROLES },
    { path: "/reports", label: ["Reports", "အစီရင်ခံစာများ"], icon: ChartColumn, roles: FINANCE_ROLES },
    { path: "/excel", label: ["Excel files", "Excel ဖိုင်များ"], icon: FileSpreadsheet, roles: FINANCE_ROLES },
    { path: "/ledger", label: ["Account book", "စာရင်းစာအုပ်"], icon: BookOpen, roles: OFFICE },
  ],
];
const SETTINGS: Item = { path: "/settings", label: ["Settings", "ဆက်တင်"], icon: Settings, roles: OFFICE };

export function Sidebar({ open, onClose, onLogout }: { open: boolean; onClose: () => void; onLogout: () => void }) {
  const { tx, t, pick } = useLang();
  const path = usePathname();
  const { can, school } = useUser();
  const row = "flex min-h-[42px] w-full items-center gap-3 rounded-btn px-3 py-1 text-start font-semibold leading-snug transition duration-150";
  const link = ({ path: to, label, icon: Icon, roles }: Item) => {
    if (!can(roles)) return null;
    const active = path === `/finance${to}`;
    return <Link key={to} href={`/finance${to}`} onClick={onClose} aria-current={active ? "page" : undefined} className={`${row} ${active ? "bg-active text-on-active" : "hover:bg-hover"}`}><Icon size={21} aria-hidden className="shrink-0" />{tx(label)}</Link>;
  };
  return (
    <>
      {open && <div className="no-print fixed inset-0 z-30 bg-ink/50 lg:hidden" onClick={onClose} />}
      <aside
        className={`sidebar no-print fixed inset-y-3 start-3 z-40 flex w-[var(--sidebar-width)] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-card bg-[var(--sidebar)] text-ink shadow-card transition-transform duration-150 lg:visible lg:inset-y-4 lg:start-4 lg:translate-x-0 ${open ? "" : "invisible -translate-x-[110%]"}`}
      >
        <div className="mx-4 flex shrink-0 items-center gap-3 border-b border-line py-4"><span className="text-brand"><Owl size={30} /></span><div className="min-w-0"><b className="block text-xl leading-tight font-extrabold">ZeeQwat</b><small className="block truncate text-muted">{pick(school?.name)}</small></div></div>
        <nav aria-label={t("Finance menu", "ဘဏ္ဍာရေးမီနူး")} className="flex-1 overflow-y-auto px-3 py-2 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
          {SECTIONS.map((items, i) => <div key={i} className={i ? "mt-1.5 border-t border-line pt-1.5" : ""}>{items.map(link)}</div>)}
        </nav>
        <div className="border-t border-line px-3 py-2">
          {link(SETTINGS)}
          <button type="button" onClick={onLogout} className={`${row} hover:bg-hover`}><LogOut size={21} aria-hidden className="shrink-0" />{t("Sign out", "ထွက်ရန်")}</button>
        </div>
      </aside>
    </>
  );
}
