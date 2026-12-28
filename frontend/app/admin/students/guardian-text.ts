// The text for a guardian form or API message in the UI language.

import { useTranslations } from "next-intl";

import { useAcademicText } from "@/components/academics/form-errors";

// The guardian API's exact messages, mapped to keys under `admin.guardians`.
// Two have the same text as a Zod error, so they reuse its `errors.*` key.
const MESSAGE_KEYS: Record<string, string> = {
  "Enter a Myanmar mobile number, such as 09 123 456 789.": "errors.phoneInvalid",
  "Choose an existing guardian or enter a new one.": "errors.chooseGuardian",
  "This guardian is already linked to this student.": "messages.alreadyLinked",
  "Another guardian was just made the fee payer. Reload and try again.": "messages.payerRace",
  "This account is already linked to another guardian.": "messages.accountTaken",
  "Unlink the current account first.": "messages.unlinkFirst",
  "This guardian has no linked account.": "messages.noAccount",
};

/**
 * Text for a message in the UI language: a Zod key from lib/guardian-form.ts
 * (`admin.guardians.errors.*`), else one of the guardian API's messages, else
 * whatever `useAcademicText` makes of it (the shared academic messages, or the
 * message as sent).
 */
export function useGuardianText(): (message: string) => string {
  const t = useTranslations("admin.guardians");
  const academicText = useAcademicText();
  return (message) => {
    if (t.has(`errors.${message}`)) {
      return t(`errors.${message}`);
    }
    return Object.hasOwn(MESSAGE_KEYS, message) ? t(MESSAGE_KEYS[message]) : academicText(message);
  };
}
