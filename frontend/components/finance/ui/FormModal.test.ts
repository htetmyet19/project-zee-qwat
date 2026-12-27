import { describe, expect, it } from "vitest";

import { schemaFor } from "./FormModal";

const schema = schemaFor([
  { name: "amount", label: "common.amount", required: true },
  { name: "note", label: "common.reason" },
]);

describe("schemaFor", () => {
  it("asks for the required fields that are on screen", () => {
    for (const amount of [undefined, null, ""]) {
      const result = schema.safeParse({ amount });
      expect(result.error?.issues.map((i) => [i.path[0], i.message])).toEqual([["amount", "ui.fillInThisField"]]);
    }
  });

  it("keeps values that the form does not show, such as rows and files", () => {
    const values = { amount: "0", lines: [{ percent: "50" }] };
    expect(schema.parse(values)).toEqual(values);
  });
});
