import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import en from "@/messages/en.json";

import { FormDialog } from "./dialogs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
        <FormDialog trigger="Ask for leave" title="Leave request">
          {() => <input aria-label="Reason" />}
        </FormDialog>
      </NextIntlClientProvider>,
    );
  });
  act(() => button("Ask for leave").click());
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const dialog = () => document.querySelector('[role="dialog"]');
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === name)!;
const pressEscape = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });

function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[aria-label="Reason"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("FormDialog", () => {
  it("closes in any way while nothing is typed, and focus goes back to its button", async () => {
    expect(dialog()?.textContent).toContain("Leave request");
    pressEscape();
    expect(dialog()).toBeNull();
    await act(() => new Promise((done) => setTimeout(done, 0)));
    expect(document.activeElement).toBe(button("Ask for leave"));
  });

  it("keeps what was typed until the teacher presses Cancel", () => {
    type("Family matter");
    pressEscape();
    expect(document.querySelector<HTMLInputElement>('[aria-label="Reason"]')?.value).toBe("Family matter");
    act(() => button(en.common.cancel).click());
    expect(dialog()).toBeNull();
    act(() => button("Ask for leave").click());
    pressEscape();
    expect(dialog()).toBeNull();
  });
});
