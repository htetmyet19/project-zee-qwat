"use server";

import { revalidatePath } from "next/cache";

import { submitPayment } from "./payments";
import type { PaymentDraft, SubmitResult } from "./types";

/** Called by the payment form. Anyone can call it directly, so submitPayment checks everything. */
export async function submitPaymentAction(
  childId: string,
  invoiceId: string,
  requestKey: string,
  draft: PaymentDraft,
): Promise<SubmitResult> {
  const result = await submitPayment(childId, invoiceId, requestKey, draft);
  if (result.ok) {
    // Forget the pages the browser kept, so Back never shows an old amount or an already used form.
    revalidatePath("/parents/[childId]", "layout");
  }
  return result;
}
