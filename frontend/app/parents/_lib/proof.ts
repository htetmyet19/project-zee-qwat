// Checks the proof of payment in the browser. The sample version never uploads
// it; the real API must make the same checks on the server.

import type { ProofErrorCode } from "./types";

export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
export const PROOF_EXTENSIONS = ".jpg,.jpeg,.png,.pdf";

/** The first bytes of a real file of each type. */
const JPG = [0xff, 0xd8, 0xff];
const SIGNATURES: Record<string, number[]> = {
  jpg: JPG,
  jpeg: JPG,
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
};

/** What is wrong with the file, or null. The name alone proves nothing, so this reads the content. */
export async function checkProof(file: File | null): Promise<ProofErrorCode | null> {
  if (!file) {
    return "proofRequired";
  }
  if (file.size > MAX_PROOF_BYTES) {
    return "proofSize";
  }
  const signature = SIGNATURES[file.name.split(".").at(-1)?.toLowerCase() ?? ""];
  if (!signature) {
    return "proofType";
  }
  const start = new Uint8Array(await file.slice(0, signature.length).arrayBuffer());
  return signature.every((byte, index) => start[index] === byte) ? null : "proofType";
}
