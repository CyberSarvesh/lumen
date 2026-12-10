import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RichMarkdown, splitFences } from "../markdown";

const html = (md: string) => renderToStaticMarkup(React.createElement(RichMarkdown, { content: md }));

describe("fenced blocks", () => {
  it("splits text and fences, and notices one left open", () => {
    const segs = splitFences('Before\n```visual\n{"type":"function","functions":["x^2"]}\n```\nAfter $x$\n```py\nprint(1)');
    expect(segs.map((s) => s.kind + (s.kind === "fence" ? `:${s.lang}:${s.closed}` : ""))).toEqual([
      "text",
      "fence:visual:true",
      "text",
      "fence:py:false",
    ]);
  });

  it("draws visuals, embeds simulations, and shows other code as code", () => {
    const out = html('Look:\n```visual\n{"type":"function","functions":["x^2"],"title":"A parabola"}\n```\n```js\nconst a = 1 < 2;\n```');
    expect(out).toContain("lumen-visual");
    expect(out).toContain("A parabola");
    expect(out).toContain("<path");
    expect(out).toContain('class="code-block"');
    expect(out).toContain("const a = 1 &lt; 2;");
    expect(html("```instrument\nreaction_kinetics\n```")).toContain("instrument-embed");
    expect(html("```instrument\nno_such_sim\n```")).toContain("No simulation called");
  });

  it("shows a placeholder while a drawing is still being written, and errors gently", () => {
    expect(html('```visual\n{"type":"func')).toContain("Drawing…");
    expect(html('```visual\n{"type":"pie"}\n```')).toContain("Couldn&#x27;t draw this");
  });

  it("leaves maths and ordinary prose as before", () => {
    const out = html("Hello **world**, $x^2$\n\n$$\\int_0^1 x\\,dx$$\n\n- one\n- two");
    expect(out).toContain("<strong>world</strong>");
    expect(out).toContain("math-display");
    expect(out).toContain("prose-list");
  });
});
