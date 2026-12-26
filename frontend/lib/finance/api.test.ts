import { describe, expect, it, vi } from "vitest";

import { api, FinanceError, url } from "./api";

const answer = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));

describe("lib/finance/api", () => {
  it("ends every address with a slash, before the query", () => {
    expect(url("invoices/3")).toBe("/api/finance/invoices/3/");
    expect(url("export", { lang: "my", only: undefined, page: 2 })).toBe("/api/finance/export/?lang=my&page=2");
    expect(url("students?q=S005")).toBe("/api/finance/students/?q=S005");
  });

  it("sends a file as a form and leaves the content type to the browser", async () => {
    answer({ id: 1 });
    await api("expenses", { amount: "500", bill: new File(["x"], "bill.pdf") });
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(init?.body).toBeInstanceOf(FormData);
    expect(new Headers(init?.headers).has("Content-Type")).toBe(false);
  });

  it("keeps the message of the server in both languages, and the fields", async () => {
    const message = { en: "Not enough", my: "မလောက်ပါ" };
    answer({ message, fields: { amount: message } }, 400);
    const error = await api("payments", { amount: "1" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FinanceError);
    expect(error).toMatchObject({ status: 400, text: message, fields: { amount: message } });
  });

  it("explains a lost connection and an answer that is not from Finance", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed")));
    await expect(api("me")).rejects.toMatchObject({ text: "common.noConnectionCheckTheInternetAnd" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<h1>500</h1>", { status: 500 })));
    await expect(api("me")).rejects.toMatchObject({ status: 500, text: "common.somethingWentWrongNothingWasSaved" });
  });
});
