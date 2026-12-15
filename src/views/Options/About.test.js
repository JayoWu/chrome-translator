/* eslint-disable testing-library/no-container, testing-library/no-unnecessary-act */
import { act } from "react";
import { createRoot } from "react-dom/client";
import About from "./About";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../hooks/Setting", () => ({
  useSetting: () => ({ setting: { uiLang: "zh" } }),
}));

jest.mock("react-markdown", () => {
  const React = require("react");
  return ({ children }) => React.createElement("div", null, children);
});

test("shows this fork's maintainer and local attribution without fetching an upstream README", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const originalFetch = global.fetch;
  global.fetch = jest.fn();
  try {
    act(() => root.render(<About />));
    expect(container.textContent).toContain("FeiNiao (@1523369326)");
    expect(container.textContent).toContain("Windows / macOS");
    expect(
      Array.from(container.querySelectorAll("a"), (link) => link.href)
    ).toEqual([
      "https://github.com/1523369326",
      "https://github.com/1523369326/chrome-translator/releases",
      "https://github.com/1523369326/chrome-translator",
      "https://github.com/1523369326/chrome-translator/issues",
    ]);
    expect(container.textContent).not.toContain("fishjar/kiss-translator");

    const summary = container.querySelector(".MuiAccordionSummary-root");
    act(() => summary.click());
    expect(container.textContent).toContain(
      "基于 [fishjar/kiss-translator](https://github.com/fishjar/kiss-translator) 开发。"
    );
    expect(container.textContent).not.toMatch(/赞助|捐赠|赞赏/);
    expect(global.fetch).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    global.fetch = originalFetch;
  }
});
