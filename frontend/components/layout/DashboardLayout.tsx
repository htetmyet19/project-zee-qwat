"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

export function DashboardLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const client = useQueryClient();
  async function logout() {
    await api("auth/logout", {});
    client.clear();
    router.replace("/login");
  }
  return (
    <div className="lg:ps-[calc(var(--sidebar-width)+16px)] print:ps-0">
      <Sidebar open={open} onClose={() => setOpen(false)} onLogout={logout} />
      <Header onMenu={() => setOpen(true)} />
      <main className="mx-auto max-w-[1480px] px-3 pt-4 pb-8 sm:px-5">{children}</main>
    </div>
  );
}
