import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { DashboardLayout } from "@/components/layout/DashboardLayout";

import { withStudentMessages } from "./_lib/i18n";
import { STUDENT_NAV } from "./_lib/nav";

export default async function StudentsLayout({ children }: LayoutProps<"/students">) {
  const messages = withStudentMessages(await getMessages(), await getLocale());
  const t = await getTranslations("portal.names");

  return (
    <NextIntlClientProvider messages={messages}>
      <DashboardLayout nav={STUDENT_NAV} portalName={t("students")}>
        <div className="mx-auto flex max-w-4xl flex-col gap-(--space-4) text-base md:gap-(--space-6)">{children}</div>
      </DashboardLayout>
    </NextIntlClientProvider>
  );
}
