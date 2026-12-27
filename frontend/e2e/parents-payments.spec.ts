// Parent payments end to end: submitting, checking before submitting, and
// everything that must be refused. Needs both servers and the seed_demo
// accounts, like foundation.spec.ts.
//
// Submitted payments stay in the frontend server's memory, so every test uses
// a new reference number and only 1 MMK, and reads what can still be paid from
// the page. So thousands of runs fit before the frontend must be restarted.
//
// A production build must be made with NEXT_PUBLIC_PARENTS_SAMPLE_DATA=1.

import { expect, type Page, test } from "@playwright/test";

import en from "../messages/en.json";
import my from "../messages/my.json";

const FEES = "/parents/s-1001/fees";
const PAY = `${FEES}/pay/i-3`;
const PNG = { name: "slip.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a0000", "hex") };

type Messages = typeof en;
let count = 0;
const newReference = () => `E2E-${Date.now()}-${++count}`;

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("parent1@demo.zeeqwat.test");
  await page.getByLabel("Password").fill("Demo-pass-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/parents\/s-1001$/);
}

async function fillForm(page: Page, reference: string, amount = "1", { parents: { pay, fees } }: Messages = en) {
  await page.getByRole("radio", { name: fees.method.bank }).check();
  await page.getByLabel(pay.fields.amount).fill(amount);
  await page.getByLabel(pay.fields.date).fill("2026-12-29");
  await page.getByLabel(pay.fields.reference).fill(reference);
  await page.getByLabel(pay.fields.payer_name).fill("U Tun Tun");
  await page.getByLabel(pay.fields.payer_phone).fill("+95 9 123-456-789");
  await page.locator("input[type=file]").setInputFiles(PNG);
}

const review = (page: Page) => page.getByRole("button", { name: en.parents.pay.review }).click();
const submit = (page: Page) => page.getByRole("button", { name: en.parents.pay.submit, exact: true }).click();
const submitted = (page: Page, reference: string) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: reference });

/** The most that can be paid now, from the hint under the amount. */
async function available(page: Page) {
  await page.getByRole("radio", { name: en.parents.fees.method.bank }).check();
  const hint = await page.locator("#pay-amount-hint").innerText();
  return Number(hint.replace(/\D/g, ""));
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.beforeEach(({ page }) => signIn(page));

for (const [size, viewport] of [
  ["desktop", { width: 1280, height: 800 }],
  ["phone", { width: 375, height: 800 }],
] as const) {
  for (const [language, messages] of [
    ["en", en],
    ["my", my],
  ] as const) {
    test(`a payment can be submitted on a ${size} in "${language}"`, async ({ page, context, baseURL }) => {
      const { fees, pay, submitted: list } = messages.parents;
      const reference = newReference();
      await page.setViewportSize(viewport);
      await context.addCookies([{ name: "NEXT_LOCALE", value: language, url: baseURL! }]);

      await page.goto(FEES);
      const balance = await page.locator("dl").first().innerText();
      expect(await fits(page)).toBe(true);
      await page.locator(`a[href="${PAY}"]`).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(pay.title);
      await fillForm(page, reference, "1", messages);
      await expect(page.getByText(pay.demoAccount)).toBeVisible();
      await expect(page.getByText(pay.warning)).toBeVisible();
      expect(await fits(page)).toBe(true);

      await page.getByRole("button", { name: pay.review }).click();
      await expect(page.getByRole("heading", { name: pay.reviewTitle })).toBeFocused();
      await expect(page.getByText("09123456789")).toBeVisible();
      await expect(page.getByText(language === "my" ? "2026 ဒီဇင်ဘာ 29" : "29 Dec 2026")).toBeVisible();
      await expect(page.getByText("slip.png").first()).toBeVisible();
      expect(await fits(page)).toBe(true);

      await page.getByRole("button", { name: pay.submit, exact: true }).click();
      await expect(page.getByText(list.sent)).toBeVisible();
      const row = submitted(page, reference);
      await expect(row).toContainText(list.status.pending);
      await expect(row.getByRole("link")).toHaveCount(0); // No receipt yet.
      expect(await page.locator("dl").first().innerText()).toBe(balance);
      await expect(page.getByRole("heading", { name: fees.title, exact: true }).first()).toBeVisible();
      expect(await fits(page)).toBe(true);
    });
  }
}

test("a payment can be submitted with only the keyboard", async ({ page }) => {
  const reference = newReference();
  page.on("filechooser", (chooser) => chooser.setFiles(PNG));
  await page.goto(PAY);
  /** Presses Tab until the wanted control has the focus, as a person would. */
  const tabTo = async (selector: string) => {
    for (let i = 0; i < 60; i++) {
      if (await page.evaluate((wanted) => document.activeElement?.matches(wanted), selector)) {
        return;
      }
      await page.keyboard.press("Tab");
    }
    throw new Error(`Tab never reached ${selector}`);
  };

  await tabTo("[name=account]");
  await page.keyboard.press("Space");
  await tabTo("#pay-amount");
  await page.keyboard.type("1");
  await tabTo("#pay-date");
  await page.keyboard.type("12292026");
  await tabTo("#pay-reference");
  await page.keyboard.type(reference);
  await tabTo("#pay-payer_name");
  await page.keyboard.type("U Tun Tun");
  await tabTo("#pay-payer_phone");
  await page.keyboard.type("09123456789");
  await tabTo("#pay-evidence");
  await page.keyboard.press("Enter");
  await expect(page.getByText("slip.png")).toBeVisible();
  await tabTo("#pay-payer_note");
  await tabTo("form button[type=submit]");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: en.parents.pay.reviewTitle })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: en.parents.pay.submit, exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: en.parents.submitted.sent })).toBeFocused();
  await expect(submitted(page, reference)).toHaveCount(1);
});

test("a double click, a refresh and Back never submit twice", async ({ page }) => {
  const reference = newReference();
  await page.goto(FEES);
  await page.locator(`a[href="${PAY}"]`).click();
  await fillForm(page, reference);
  await review(page);
  await page.getByRole("button", { name: en.parents.pay.submit, exact: true }).dblclick();
  await expect(page.getByText(en.parents.submitted.sent)).toBeVisible();
  await expect(submitted(page, reference)).toHaveCount(1);

  await page.reload();
  await expect(submitted(page, reference)).toHaveCount(1);

  // Back opens an empty form, and a new payment from it still works.
  await page.goBack();
  await expect(page.getByRole("heading", { name: en.parents.pay.title })).toBeVisible();
  await expect(page.getByLabel(en.parents.pay.fields.amount)).toHaveCount(0);
  await fillForm(page, reference.toLowerCase());
  await review(page);
  await submit(page);
  await expect(page.locator("#pay-reference-error")).toHaveText(en.parents.pay.errors.referenceUsed);
  await expect(page.locator("#pay-reference")).toBeFocused();
  const second = newReference();
  await page.locator("#pay-reference").fill(second);
  await review(page);
  await submit(page);
  await expect(submitted(page, second)).toHaveCount(1);
  await expect(submitted(page, reference)).toHaveCount(1);
});

test("Back and Change details return to the form as it was typed", async ({ page }) => {
  const reference = newReference();
  await page.goto(PAY);
  await fillForm(page, reference);
  for (const goBack of [
    () => page.goBack(),
    () => page.getByRole("button", { name: en.parents.pay.change }).click(),
  ]) {
    await review(page);
    await expect(page.getByRole("heading", { name: en.parents.pay.reviewTitle })).toBeVisible();
    await goBack();
    await expect(page.getByLabel(en.parents.pay.fields.reference)).toHaveValue(reference);
    await expect(page.getByText("slip.png")).toBeVisible();
  }
  // A refresh during the review starts again, without submitting.
  await review(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: en.parents.pay.reviewTitle })).toHaveCount(0);
  await page.goto(FEES);
  await expect(submitted(page, reference)).toHaveCount(0);
});

test("mistakes are shown beside their fields and nothing typed is lost", async ({ page }) => {
  await page.goto(PAY);
  const most = await available(page);
  await fillForm(page, newReference(), String(most + 1));
  await page.getByLabel(en.parents.pay.fields.date).fill("2026-12-31");
  await page.getByLabel(en.parents.pay.fields.payer_phone).fill("12345");
  await review(page);
  await expect(page.locator("#pay-amount-error")).toHaveText(
    en.parents.pay.errors.amountTooMuch.replace("{max}", en.parents.money.replace("{amount}", most.toLocaleString("en-US"))),
  );
  await expect(page.locator("#pay-amount")).toBeFocused();
  await expect(page.locator("#pay-date-error")).toHaveText(en.parents.pay.errors.dateFuture);
  await expect(page.locator("#pay-payer_phone-error")).toHaveText(en.parents.pay.errors.phoneInvalid);
  await expect(page.locator("#pay-payer_name")).toHaveValue("U Tun Tun");
});

test("a wrong file renamed to .jpg is refused", async ({ page }) => {
  await page.goto(PAY);
  await fillForm(page, newReference());
  await page.locator("input[type=file]").setInputFiles({
    name: "program.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("MZ this is a program"),
  });
  await expect(page.locator("#pay-evidence-error")).toHaveText(en.parents.pay.errors.proofType);
  await review(page);
  await expect(page.locator("#pay-evidence")).toBeFocused();
  await expect(page.getByRole("heading", { name: en.parents.pay.reviewTitle })).toHaveCount(0);
});

test("two payments can't be more than the remaining amount together", async ({ page, context }) => {
  const [first, second] = [newReference(), newReference()];
  const other = await context.newPage();
  await page.goto(PAY);
  await other.goto(PAY);
  const most = await available(page);
  await fillForm(page, first, "1");
  await fillForm(other, second, String(most)); // Fits when it is typed, not when it is sent.
  await review(page);
  await review(other);
  await submit(page);
  await expect(submitted(page, first)).toHaveCount(1);
  await submit(other);
  await expect(other.locator("#pay-amount-error")).toContainText((most - 1).toLocaleString("en-US"));
  await expect(other.locator("#pay-reference")).toHaveValue(second);
  await other.goto(FEES);
  await expect(submitted(other, second)).toHaveCount(0);
});

test("other invoices: another child's is not found, a paid one has no form", async ({ page }) => {
  for (const path of ["s-1001/fees/pay/i-8", "s-1003/fees/pay/i-10", "s-1001/fees/pay/i-10", "s-1001/fees/pay/nope"]) {
    const response = await page.goto(`/parents/${path}`);
    expect(response?.status(), path).toBe(404);
  }
  await page.goto(`${FEES}/pay/i-2`);
  await expect(page.getByText(en.parents.pay.paid)).toBeVisible();
  await expect(page.locator("form")).toHaveCount(0);
});

test("cash is paid at the office, without a form", async ({ page }) => {
  await page.goto(PAY);
  await page.getByRole("radio", { name: en.parents.fees.method.cash }).check();
  await expect(page.getByText(en.parents.pay.cash)).toBeVisible();
  await expect(page.getByLabel(en.parents.pay.fields.amount)).toHaveCount(0);
  await expect(page.getByRole("button", { name: en.parents.pay.review })).toHaveCount(0);
});

test("a rejected payment can be submitted again", async ({ page, context, baseURL }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto(FEES);
  await submitted(page, "DEMO-BANK-0002").first().getByRole("link", { name: en.parents.submitted.again }).click();
  await expect(page.getByText(en.parents.pay.rejected)).toBeVisible();
  await expect(page.locator("#pay-reference")).toHaveValue("DEMO-BANK-0002");

  // The form is already filled in, so the server draws it too: both must agree.
  await context.addCookies([{ name: "NEXT_LOCALE", value: "my", url: baseURL! }]);
  await page.reload();
  await expect(page.locator("#pay-date-hint")).toContainText("2026 ဒီဇင်ဘာ 30");
  expect(errors).toEqual([]);
});
