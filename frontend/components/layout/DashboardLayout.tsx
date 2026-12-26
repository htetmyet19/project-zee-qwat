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
import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import type { NavItem } from "@/lib/nav";
import { fetchMeWithCookie } from "@/lib/server-me";
import { ME_QUERY_KEY } from "@/services/auth";

export async function DashboardLayout({
  nav,
  portalName,
  search,
  notifications,
  children,
}: {
  nav: NavItem[];
  portalName: string;
  /** The portal's own search box and bell; without them the shared placeholders show. */
  search?: ReactNode;
  notifications?: ReactNode;
  children: ReactNode;
}) {
  const queryClient = new QueryClient();
  // On null (signed out or backend down) nothing is seeded and the browser
  // fetches /api/auth/me/ itself after hydration.
  const me = await fetchMeWithCookie((await headers()).get("cookie"));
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
          <Header
            nav={nav.map(({ key, href }) => ({ key, href }))}
            portalName={portalName}
            menu={<MobileNav items={items} portalName={portalName} />}
            search={search}
            notifications={notifications}
          />
          <main className="flex-1 p-(--space-4) md:p-(--space-6)">{children}</main>
        </div>
      </div>
    </HydrationBoundary>
  );
}
