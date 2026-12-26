import { Banknote, Landmark, Smartphone } from "lucide-react";
import type { Option } from "@/components/finance/ui";
import type { MoneyAccount } from "@/lib/finance/api";
import type { Ref } from "@/lib/finance/i18n";

export const ACCOUNT_ICONS = { cash: Banknote, bank: Landmark, wallet: Smartphone };
/** Cash, bank and wallet as large buttons with a picture. */
export const accountOptions = (rows: MoneyAccount[], pick: (r: Ref) => string): Option[] => rows.map((a) => ({ value: a.id, label: pick(a), icon: ACCOUNT_ICONS[a.kind] }));
