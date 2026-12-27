"use client";
import { createContext, useContext, type ReactNode } from "react";
import { ErrorNote, Loading } from "@/components/finance/ui";
import { useMe } from "@/services/auth";
import { useApi } from "./api";
import type { Both, Text } from "./i18n";
import type { Position } from "./positions";

export type FinanceMe = { position: Position; school: { name: Both; address: Both; phone: string } };
export type User = FinanceMe & { id: number; email: string; name: string };

/** Finance is used by the school clerk, so an account with admin rights is also shown as the clerk here. This is only the title: rights come from the position. */
const CLERK: Text = "common.schoolClerk";
export const POSITION_NAMES: Record<Position, Text> = { admin: CLERK, clerk: CLERK, manager: "common.financeManager", cashier: "common.cashier" };

const Context = createContext<User | null>(null);

/** Adds the position in Finance to the signed-in person. The server checks every request again. */
export function FinanceSession({ children, fallback }: { children: ReactNode; /** Shown instead of the loading sign or the error, for small parts such as the bell. */ fallback?: ReactNode }) {
  const me = useMe();
  const finance = useApi<FinanceMe>("me");
  const error = me.error ?? finance.error;
  if (fallback !== undefined && (error || !me.data || !finance.data)) return fallback;
  if (error) return <ErrorNote error={error} />;
  if (!me.data || !finance.data) return <Loading />;
  const { id, email, full_name } = me.data;
  return <Context value={{ ...finance.data, id, email, name: full_name }}>{children}</Context>;
}

export function useUser() {
  const user = useContext(Context);
  if (!user) throw new Error("useUser needs FinanceSession");
  return { ...user, can: (positions: Position[]) => positions.includes(user.position) };
}
