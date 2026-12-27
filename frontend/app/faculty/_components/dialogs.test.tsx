import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import en from "@/messages/en.json";

import { ConfirmDialog, FormDialog } from "./dialogs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(node: ReactNode) {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
        {node}
      </NextIntlClientProvider>,
    );
  });
}

const dialog = () => document.querySelector('[role="dialog"]');
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === name)!;
const pressEscape = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });

/** Radix moves the focus just after the window closes. */
const focusMoves = () => act(() => new Promise((done) => setTimeout(done, 0)));

function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[aria-label="Reason"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("FormDialog", () => {
  beforeEach(() => {
    render(
      <FormDialog trigger="Ask for leave" title="Leave request">
        {() => <input aria-label="Reason" />}
      </FormDialog>,
    );
    act(() => button("Ask for leave").click());
  });

  it("closes in any way while nothing is typed, and focus goes back to its button", async () => {
    expect(dialog()?.textContent).toContain("Leave request");
    pressEscape();
    expect(dialog()).toBeNull();
    await focusMoves();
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

function Publish() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={opener} onClick={() => setOpen(true)}>
        Publish
      </button>
      <ConfirmDialog
        open={open}
        title="Publish homework?"
        description="Students will see it."
        confirm="Yes, publish"
        pending={false}
        onConfirm={() => setOpen(false)}
        onClose={() => setOpen(false)}
        returnFocusTo={opener}
      />
    </>
  );
}

describe("ConfirmDialog", () => {
  it.each([
    ["Cancel", () => act(() => button(en.common.cancel).click())],
    ["Escape", pressEscape],
  ])("gives the focus back to its button after %s", async (_, close) => {
    render(<Publish />);
    act(() => button("Publish").click());
    expect(dialog()?.textContent).toContain("Publish homework?");
    close();
    expect(dialog()).toBeNull();
    await focusMoves();
    expect(document.activeElement).toBe(button("Publish"));
  });
});
