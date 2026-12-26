// The student portal keeps its own texts so five teams don't edit the shared
// messages files at once. Shared texts (logout, menus, roles) stay shared.

import type { AbstractIntlMessages } from "next-intl";

import en from "../_messages/en.json";
import my from "../_messages/my.json";

export function withStudentMessages(shared: AbstractIntlMessages, locale: string): AbstractIntlMessages {
  const own = locale === "my" ? my : en;
  return { ...shared, nav: { ...(shared.nav as AbstractIntlMessages), ...own.nav }, students: own.students };
}
