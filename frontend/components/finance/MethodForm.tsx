"use client";
import { Banknote, Landmark, QrCode, Smartphone } from "lucide-react";
import { FormModal, type Field } from "@/components/finance/ui";
import { useAction } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";

export type Method = { id: number; name_en: string; name_my: string; kind: string; number: string; qr: boolean; is_active: boolean };

/** Ways to pay that are well known in Myanmar. The rest is entered by name. */
const KNOWN = [
  { key: "kbzpay", en: "KBZPay", my: "KBZPay", icon: Smartphone }, { key: "ayapay", en: "AYA Pay", my: "AYA Pay", icon: Smartphone },
  { key: "wavepay", en: "WavePay", my: "WavePay", icon: Smartphone }, { key: "cbpay", en: "CB Pay", my: "CB Pay", icon: Smartphone },
  { key: "mmqr", en: "QR code (MMQR)", my: "QR ကုဒ် (MMQR)", icon: QrCode },
];
const OTHER = [
  { key: "bank", text: "settings.bankAccount", icon: Landmark }, { key: "wallet", text: "settings.anotherWallet", icon: Smartphone }, { key: "cash", text: "settings.cashDrawer", icon: Banknote },
];

/** Adds a payment method, or changes the one given. The type of an existing one stays, because the account book depends on it. */
export function MethodForm({ method, methods, onClose }: { method?: Method; methods: Method[]; onClose: () => void }) {
  const { t, both } = useLang();
  const { save } = useAction();
  const known = KNOWN.filter((k) => !methods.some((m) => m.name_en === k.en));
  const names: Field[] = [{ name: "name_my", label: "common.burmeseName", required: true }, { name: "name_en", label: "common.englishName", required: true }];
  const number: Field = { name: "number", label: "settings.accountOrPhoneNumber" };
  const qr: Field = { name: "qr", label: "settings.qrPicture", type: "file", hint: t("settings.saveTheQrCodeFromThe") };
  if (method)
    return (
      <FormModal
        title={`${t("settings.change")}: ${both(method.name_en, method.name_my)}`} onClose={onClose} initial={{ name_my: method.name_my, name_en: method.name_en, number: method.number }}
        fields={[...names, { ...number, full: true }, ...(method.kind === "cash" ? [] : [qr, ...(method.qr ? [{ name: "remove_qr", label: "settings.removeTheQrCode", type: "check", full: true, show: (v) => !v.qr } satisfies Field] : [])])]}
        save={({ name_my, name_en, number: no, qr: file, remove_qr }) => save(`money-accounts/${method.id}/edit`, { name_my, name_en, number: no, qr: file, remove_qr: file ? undefined : !!remove_qr }, "common.saved", "PATCH")}
      />
    );
  return (
    <FormModal
      title={t("settings.addAPaymentMethod")} onClose={onClose}
      fields={(v) => [
        { name: "which", label: "settings.whichOne", type: "choice", required: true, options: [...known.map((k) => ({ value: k.key, label: both(k.en, k.my), icon: k.icon })), ...OTHER.map((o) => ({ value: o.key, label: t(o.text), icon: o.icon }))] },
        ...(OTHER.some((o) => o.key === v.which) ? names : []), ...(v.which && v.which !== "cash" ? [{ ...number, full: true }, qr] : []),
      ]}
      save={(v) => {
        const chosen = KNOWN.find((k) => k.key === v.which);
        return save("money-accounts", { name_en: chosen?.en ?? v.name_en, name_my: chosen?.my ?? v.name_my, kind: chosen ? "wallet" : v.which, number: v.which === "cash" ? "" : v.number, qr: v.which === "cash" ? undefined : v.qr, is_active: true }, "common.saved");
      }}
    />
  );
}
