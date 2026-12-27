// Teachers may type marks with Myanmar (၄၅) or Latin (45) digits.

const MYANMAR_ZERO = 0x1040;

export function toLatinDigits(text: string): string {
  return text.replace(/[\u1040-\u1049]/g, (digit) => String(digit.charCodeAt(0) - MYANMAR_ZERO));
}

export function localDigits(value: string | number, locale: string): string {
  const text = String(value);
  return locale === "my"
    ? text.replace(/\d/g, (digit) => String.fromCharCode(MYANMAR_ZERO + Number(digit)))
    : text;
}
