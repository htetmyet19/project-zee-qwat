// The Myanmar mobile phone rule for the Admin portal: the same rule and cases
// as the backend's apps/students/phone.py. It is a copy of normalizePhone in
// app/parents/_lib/payment-rules.ts, because the Admin portal never imports
// from another portal's files.

/** "+95 9 123-456-789" → "09123456789"; null when it isn't a Myanmar mobile number. */
export function normalizePhone(typed: string): string | null {
  // \u2010-\u2015 are the longer dashes that phones and documents insert.
  const digits = latinDigits(typed).replace(/[\s\u2010-\u2015-]/g, "");
  // Without the `u` flag \d is ASCII 0-9 only, so fullwidth and Arabic-Indic digits are refused.
  const match = /^(?:\+959|09)(\d{7,9})$/.exec(digits);
  return match ? `09${match[1]}` : null;
}

/** Burmese keyboards type ၀-၉. */
function latinDigits(text: string): string {
  return text.replace(/[\u1040-\u1049]/g, (digit) => String(digit.charCodeAt(0) - 0x1040));
}
