import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/noto-sans-myanmar/400.css";
import "@fontsource/noto-sans-myanmar/600.css";
import "@fontsource/noto-sans-myanmar/700.css";
import "./globals.css";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Providers } from "./providers";

export const metadata: Metadata = { title: "ZeeQwat ဘဏ္ဍာရေး · Finance" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Burmese unless the person has chosen English before.
  const lang = (await cookies()).get("zq-lang")?.value === "en" ? "en" : "my";
  return <html lang={lang} suppressHydrationWarning><body><Providers lang={lang}>{children}</Providers></body></html>;
}
