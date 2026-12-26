import type { Metadata } from "next";
import { Inter, Noto_Sans_Myanmar } from "next/font/google";
import { getLocale, getMessages, getTimeZone, getTranslations } from "next-intl/server";

import { Providers } from "./providers";
import "./globals.css";

// styles/theme.css builds --font-family from these two variables.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const notoSansMyanmar = Noto_Sans_Myanmar({
  variable: "--font-noto-myanmar",
  subsets: ["myanmar"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return { title: t("name") };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const messages = await getMessages();
  const timeZone = await getTimeZone();

  return (
    <html lang={locale} className={`${inter.variable} ${notoSansMyanmar.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Providers locale={locale} messages={messages} timeZone={timeZone}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
