import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

// Every instrument has to work without a mouse. These are the mistakes that are easy to make.
const files = readdirSync("components", { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => [f.replace(/\\/g, "/"), readFileSync(`components/${f}`, "utf8")] as const);
/** Each opening tag of this kind, whole. */
const tags = (code: string, name: string) =>
  [...code.matchAll(new RegExp(`<${name}\\b`, "g"))].map((m) => {
    let depth = 0;
    for (let i = m.index; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}") depth--;
      else if (code[i] === ">" && depth === 0) return code.slice(m.index, i);
    }
    return "";
  });

describe.each(files)("%s, without a mouse", (_file, code) => {
  it("reports a slider moved by a key, and names it", () => {
    expect(code).not.toContain("onMouseUp");
    for (const t of tags(code, "input").filter((x) => x.includes('type="range"'))) {
      expect(t).toContain("aria-label");
      expect(t).toContain("settles(");
    }
  });

  it("lets keys do what a press on a drawing does", () => {
    for (const t of [...tags(code, "canvas"), ...tags(code, "svg")]) {
      if (t.includes("onClick=")) expect(t).toMatch(/tabIndex=[\s\S]*onKeyDown=|onKeyDown=[\s\S]*tabIndex=/);
      expect(t).toMatch(/aria-label|aria-hidden/);
    }
  });
});
