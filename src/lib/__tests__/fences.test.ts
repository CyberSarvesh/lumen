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

// What a cheap model actually wrote: a correct circuit with no "type", fenced as circuit or json.
const RC = `{
  "nodes": {"a": [0, 0], "b": [4, 0], "c": [4, 2.5], "d": [0, 2.5]},
  "parts": [
    {"kind": "battery", "a": "d", "b": "a", "v": 9},
    {"kind": "resistor", "a": "a", "b": "b", "r": "R"},
    {"kind": "capacitor", "a": "b", "b": "c", "c": 0.1},
    {"kind": "switch", "a": "c", "b": "d", "closed": true}
  ],
  "ground": "a",
  "params": [{"name": "R", "min": 5, "max": 100, "value": 20}]
}`;

describe("forgiving drawings", () => {
  it("draws a spec with no type from its fence label or its keys", () => {
    for (const lang of ["circuit", "json", "", "visual"]) {
      const out = html("```" + lang + "\n" + RC + "\n```");
      expect(out, lang).toContain("lumen-visual");
      expect(out, lang).not.toContain('class="code-block"');
    }
    expect(html('```graph\n{"functions":["x^2"]}\n```')).toContain("lumen-visual");
    expect(html('```diagram\n{"nodes":["a","b"],"edges":[["a","b"]]}\n```')).toContain("lumen-visual");
  });

  it("keeps ordinary JSON and code as code", () => {
    expect(html('```json\n{"name": "lumen", "version": 1}\n```')).toContain('class="code-block"');
    expect(html("```\nplain text\n```")).toContain('class="code-block"');
  });
});
