import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { num, readLoose } from "../looseJson";
import { normalize, type FunctionSpec } from "../visual";
import { RichMarkdown } from "../markdown";

const read = (s: string) => readLoose(s).value;
const raw = String.raw;

describe("drawings with small mistakes in them", () => {
  it("draws the slips models make", () => {
    const slips: Record<string, string> = {
      "extra comma": `{"type":"chart","labels":["a","b",],"series":[{"data":[1,2]}],}`,
      "single quotes": `{'type':'function','functions':['x^2']}`,
      "curly quotes": `{“type”:“function”,“functions”:[“x^2”]}`,
      "bare names": `{type:"function",functions:["x^2"]}`,
      comment: `{"type":"function", // a parabola\n/* wide */ "functions":["x^2"]}`,
      "bracket left open": `{"type":"diagram","edges":[["A","B"]]`,
      "bracket left out": `{"type":"chart","series":[{"data":[1,2}]}`,
      "LaTeX label": raw`{"type":"diagram","edges":[["A","B","\alpha decay"]]}`,
      "sum for a number": `{"type":"function","functions":["sin(x)"],"x":[-2*pi,2*pi]}`,
      "a sentence before": `Here it is:\n{"type":"function","functions":["x^2"]}\nEnjoy!`,
    };
    for (const [slip, src] of Object.entries(slips)) expect(normalize(src), slip).toMatchObject({ ok: true });
  });

  it("reads them as they were meant", () => {
    expect(read(`{'a':'Newton's law', b: 'it''}`)).toEqual({ a: "Newton's law", b: "it'" });
    expect(read(`{"link":"http://a.b//c", x: v*cos(a, 2), on: True, n: None, k: -3/4, c: #ff0000,}`)).toEqual({
      link: "http://a.b//c", x: "v*cos(a, 2)", on: true, n: null, k: -0.75, c: "#ff0000",
    });
    expect(read(`{a: e, b: pi, c: .5, d: +3, day: 2024-05-01}`)).toEqual({ a: "e", b: Math.PI, c: 0.5, d: 3, day: "2024-05-01" });
    expect(read(`{"note":"two\nlines", "u":"\\u03b1",}`)).toEqual({ note: "two\nlines", u: "α" });
    expect(read(`{"a":{"b":[1,{"c":2`)).toEqual({ a: { b: [1, { c: 2 }] } });
  });

  it("shows LaTeX as symbols, even where JSON would read \\t or \\b", () => {
    expect(read(raw`{"a":"\theta and \beta","b":"\\theta","c":"\frac{a+b}{2}","d":"\\sqrt{x}","e":"\text{mass}"}`)).toEqual({
      a: "θ and β", b: "θ", c: "(a+b)/2", d: "sqrt(x)", e: "mass",
    });
  });

  it("leaves correct JSON exactly as it was", () => {
    const ok = { type: "steps", note: "C:\\new\\table // not a comment\n\tdone", q: 'say "hi"', n: [1e-3, -2, true, null] };
    expect(readLoose(JSON.stringify(ok))).toEqual({ value: ok, repaired: false });
    expect(read(`{"note":"Let\\nu = x^2"}`)).toEqual({ note: "Let\nu = x^2" });
    expect(read(raw`{"note":"E = h\\nu"}`)).toEqual({ note: "E = hν" });
  });

  it("gives up rather than guess", () => {
    for (const src of [
      `{"type":"diagram","edges":[["A","B`,
      `{"type":`,
      `{"type":"function"}, "functions":["x"]}`,
      `{"x":[-6,6,"y":[1,2]}`,
      `{"type":"chart" "kind":"bar"}`,
      "no drawing here",
      "",
    ])
      expect(() => read(src), src).toThrow();
    expect(normalize(`{"type":"diagram","edges":[["A","B`)).toMatchObject({ ok: false, error: expect.stringContaining("valid JSON") });
  });

  it("takes pi in quotes as a number, but not a date", () => {
    const r = normalize(`{"type":"function","functions":["sin(x)"],"x":["-2*pi","2*pi"]}`);
    expect(r.ok && (r.spec as FunctionSpec).x).toEqual([-2 * Math.PI, 2 * Math.PI]);
    expect(num("2024-05")).toBeNull();
    expect(num("R")).toBeNull();
    expect(num("4")).toBe(4);
  });

  it("still shows code as code", () => {
    const html = (md: string) => renderToStaticMarkup(React.createElement(RichMarkdown, { content: md }));
    expect(html("```js\n{ nodes: ['a'], edges: [['a','b']] }\n```")).toContain("code-block");
    expect(html("```\n{ labels: ['a'], series: [{ data: [1] }], }\n```")).toContain("code-block");
    expect(html('```json\n{"type":"function","functions":["x^2"],}\n```')).toContain("lumen-visual");
  });
});
