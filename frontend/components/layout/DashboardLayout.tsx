// Shared portal shell: sidebar, header and the page area. Each portal's
// app/<portal>/layout.tsx renders it with its own NavItem list.
//
// A Server Component, so it can read the session cookie and seed the ["me"]
// query: the header and pages then render the user's name and school in the
// first HTML instead of after a client-side fetch.

import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import type { NavItem } from "@/lib/nav";
import { ME_QUERY_KEY } from "@/services/auth";
import type { Me } from "@/types/api";

/** The signed-in user, or `null` if signed out or the backend is unreachable. */
async function fetchMe(): Promise<Me | null> {
  const cookie = (await headers()).get("cookie");
  if (!cookie) {
    return null;
  }
  try {
    const response = await fetch(`${process.env.BACKEND_URL}/api/auth/me/`, {
      headers: { cookie, accept: "application/json" },
      cache: "no-store",
    });
    return response.status === 200 ? ((await response.json()) as Me) : null;
  } catch (error) {
    // The browser fetches /api/auth/me/ itself after hydration.
    console.error("DashboardLayout: could not reach the backend to load the user", error);
    return null;
  }
}

export async function DashboardLayout({
  nav,
  portalName,
  children,
}: {
  nav: NavItem[];
  portalName: string;
  children: ReactNode;
}) {
  const queryClient = new QueryClient();
  const me = await fetchMe();
  if (me) {
    queryClient.setQueryData(ME_QUERY_KEY, me);
  }
  const items = nav.map(({ icon: Icon, ...item }) => ({
    ...item,
    icon: <Icon aria-hidden className="size-4 shrink-0" />,
  }));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="flex flex-1">
        <Sidebar items={items} portalName={portalName} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header />
          <main className="flex-1 p-(--space-6)">{children}</main>
        </div>
      </div>
    </HydrationBoundary>
  );
}
