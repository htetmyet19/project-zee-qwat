import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import messages from "@/messages/en.json";

import { Brand } from "./Brand";
import { Logo } from "./Logo";

function render(node: ReactNode) {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages}>
      {node}
    </NextIntlClientProvider>,
  );
  return host;
}

describe("Logo", () => {
  it("is a labelled image when shown on its own", () => {
    const svg = render(<Logo height={40} />).querySelector("svg")!;
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("ZeeQwat logo");
    expect(svg.getAttribute("aria-hidden")).toBeNull();
  });

  it("keeps the sketch's 1.58 aspect ratio", () => {
    const svg = render(<Logo height={28} />).querySelector("svg")!;
    expect(svg.getAttribute("height")).toBe("28");
    expect(svg.getAttribute("width")).toBe("44");
  });
});

describe("Brand", () => {
  it("shows the name and hides the mark from screen readers", () => {
    const host = render(<Brand markHeight={32} textClassName="text-(length:--font-size-section)" />);
    const svg = host.querySelector("svg")!;
    expect(host.textContent).toBe("ZeeQwat");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("role")).toBeNull();
    expect(svg.getAttribute("aria-label")).toBeNull();
  });
});
