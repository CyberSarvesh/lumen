import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { RichMarkdown } from "../markdown";

const html = (md: string) => renderToStaticMarkup(React.createElement(RichMarkdown, { content: md }));

describe("chemical notation", () => {
  it("renders \\ce equations and units without errors", () => {
    const out = html("Water forms: $\\ce{2H2 + O2 -> 2H2O}$, and $\\ce{N2O4 <=> 2NO2}$ sits at equilibrium.");
    expect(out).toContain("katex");
    expect(out).not.toContain("katex-error");
    // Subscripts become real subscripts, not the letters "H2".
    expect(out).toContain("msub");
  });

  it("handles ions, states and display equations", () => {
    const out = html("$$\\ce{HCl(aq) + H2O(l) -> H3O+(aq) + Cl-(aq)}$$\n\na $\\pu{0.10 mol L-1}$ solution");
    expect(out).not.toContain("katex-error");
  });
});
