"use client";
import Image from "next/image";
import { url, type MoneyAccount } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";

/** The QR code of a payment method. It is a private file, so the browser loads it directly with the user's session. */
export function QrPicture({ account, size, className = "" }: { account: Pick<MoneyAccount, "id" | "en" | "my">; size: number; className?: string }) {
  const { t, pick } = useLang();
  return <Image unoptimized loading="eager" src={url(`files/qr/${account.id}`)} alt={t("common.qrCodeOf", { name: pick(account) })} width={size} height={size} style={{ width: size, height: size }} className={`rounded-(--button-radius) border border-(--border) bg-(--surface) object-contain p-(--space-2) ${className}`} />;
}
