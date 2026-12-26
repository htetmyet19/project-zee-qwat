"use client";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "./api";
import type { Both } from "./i18n";

export type Role = "admin" | "manager" | "accountant" | "cashier" | "faculty" | "student" | "parent";
export type User = { id: number; role: Role; name: Both; school: { name: Both; address: Both; phone: string } | null };

export const FINANCE_ROLES: Role[] = ["admin", "manager", "accountant", "cashier"];
export const OFFICE: Role[] = ["admin", "manager", "accountant"];
export const DECIDERS: Role[] = ["admin", "manager"];

const Context = createContext<User | null>(null);

/** Shows its children only to a signed-in finance user. The server checks every request again. */
export function FinanceSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data, error } = useQuery({ queryKey: ["me"], queryFn: () => api<{ user: User | null }>("auth/me") });
  const user = data?.user;
  const allowed = !!user?.school && FINANCE_ROLES.includes(user.role);
  useEffect(() => {
    if (data && !allowed) router.replace("/login");
  }, [data, allowed, router]);
  if (error) return <div className="p-8"><ErrorNote error={error} /></div>;
  if (!user || !allowed) return <Loading />;
  return <Context value={user}>{children}</Context>;
}

export function useUser() {
  const user = useContext(Context);
  if (!user) throw new Error("useUser needs FinanceSession");
  return { ...user, can: (roles: Role[]) => roles.includes(user.role) };
}
