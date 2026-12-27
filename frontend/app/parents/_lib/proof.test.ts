import { describe, expect, it } from "vitest";

import { checkProof, MAX_PROOF_BYTES } from "./proof";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff, 0xe0];
const PDF = [...new TextEncoder().encode("%PDF-1.7")];
const file = (name: string, bytes: number[], size = bytes.length) => {
  const data = new Uint8Array(size);
  data.set(bytes);
  return new File([data], name);
};

describe("checkProof", () => {
  it("needs a file", async () => {
    expect(await checkProof(null)).toBe("proofRequired");
  });

  it.each([
    ["slip.png", PNG],
    ["slip.jpg", JPG],
    ["SLIP.JPEG", JPG],
    ["slip.pdf", PDF],
  ])("accepts a real %s", async (name, bytes) => {
    expect(await checkProof(file(name, bytes))).toBeNull();
  });

  it("looks inside the file, so renaming one doesn't help", async () => {
    const text = [...new TextEncoder().encode("just some text")];
    expect(await checkProof(file("notes.jpg", text))).toBe("proofType");
    expect(await checkProof(file("page.pdf", [...new TextEncoder().encode("<html></html>")]))).toBe("proofType");
    // Finance also refuses a real picture under the wrong name.
    expect(await checkProof(file("picture.jpg", PNG))).toBe("proofType");
    expect(await checkProof(file("slip.exe", JPG))).toBe("proofType");
    expect(await checkProof(file("empty.jpg", []))).toBe("proofType");
  });

  it("allows up to 5 MB", async () => {
    expect(await checkProof(file("slip.jpg", JPG, MAX_PROOF_BYTES))).toBeNull();
    expect(await checkProof(file("slip.jpg", JPG, MAX_PROOF_BYTES + 1))).toBe("proofSize");
  });
});
