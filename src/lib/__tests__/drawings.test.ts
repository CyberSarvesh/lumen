import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalize, VISUAL_TYPES } from "../visual";

// What the tutor is told (data/drawings.md) and what the screen can read have to agree.
const kinds = readFileSync("data/drawings.md", "utf8")
  .replace(/\r\n/g, "\n")
  .split("\n## ")
  .slice(1)
  .map((s) => ({ id: s.split("\n")[0].trim(), examples: [...s.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]) }));

describe.each(kinds.map((k) => [k.id, k.examples] as const))("the guide on %s", (id, examples) => {
  it("only has examples that draw what they say", () => {
    expect(VISUAL_TYPES.has(id)).toBe(true);
    expect(examples.length).toBeGreaterThan(0);
    for (const e of examples) {
      const r = normalize(e);
      expect(r.ok ? "" : r.error).toBe("");
      expect(r.ok && r.spec.type).toBe(id);
      // Whole JSON as it stands: nothing for the forgiving reader to repair.
      expect(() => JSON.parse(e)).not.toThrow();
    }
  });
});

it("leaves no kind of drawing out", () => {
  const error = (normalize({ type: "pie" }) as { error: string }).error;
  for (const k of kinds) expect(error).toContain(`"${k.id}"`);
});

describe("what cheap models tend to write", () => {
  const spec = (v: unknown) => {
    const r = normalize(v);
    if (!r.ok) throw new Error(r.error);
    return r.spec;
  };

  it("lets a step keep the numbers before it", () => {
    const s = spec({ type: "steps", values: [7, 3], frames: [{ note: "Look", marks: { "0": "compare" } }, { note: "Swap", values: [3, 7] }, { note: "Done" }] });
    expect(s.type === "steps" && s.frames.map((f) => f.values)).toEqual([[7, 3], [3, 7], [3, 7]]);
  });

  it("takes a curve given by r for a polar one", () => {
    const s = spec({ type: "parametric", curves: [{ r: "cos(3*t)", theta: [0, 6.28] }] });
    expect(s.type === "parametric" && s.polar && s.curves[0].x(0)).toBe(1);
  });

  it("reads names like F_push", () => {
    const s = spec({ type: "simulation", vars: { x: 0, v_x: 0 }, rules: { x: "v_x", v_x: "F_push/m" }, params: [{ name: "F_push", min: 0, max: 50, value: 40 }, { name: "m", min: 1, max: 20, value: 10 }], draw: [{ shape: "circle", x: "x", y: 0, r: 1 }] });
    expect(s.type).toBe("simulation");
  });
});
