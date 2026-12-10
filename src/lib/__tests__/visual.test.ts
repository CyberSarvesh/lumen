import { describe, expect, it } from "vitest";
import { layoutDiagram, niceTicks, normalize, type DiagramSpec, type FunctionSpec } from "../visual";

describe("visual specs", () => {
  it("reads a function plot, loosely written, with sliders and a tangent", () => {
    const r = normalize(`{"type":"plot","functions":["a x^2", {"expr":"2 a x","label":"slope"}],
      "x":[-3,3],"tangent":1,"sliders":[{"name":"a","min":0,"max":2,"value":1}]}`);
    expect(r.ok).toBe(true);
    const s = (r as { spec: FunctionSpec }).spec;
    expect(s.type).toBe("function");
    expect(s.functions[0].f(2, { a: 1 })).toBe(4);
    expect(s.functions[1].label).toBe("slope");
    expect(s.tangent).toBe(1);
    expect(s.sliders[0]).toMatchObject({ name: "a", min: 0, max: 2, value: 1 });
  });

  it("explains what's wrong instead of failing silently", () => {
    expect(normalize("{not json").ok).toBe(false);
    const bad = normalize({ type: "function", functions: ["x +"] });
    expect(bad.ok).toBe(false);
    expect((bad as { error: string }).error).toMatch(/Can't read "x \+"/);
    expect((normalize({ type: "pie" }) as { error: string }).error).toMatch(/Unknown visual type/);
    expect(normalize({ type: "chart" }).ok).toBe(false);
  });

  it("reads charts, vectors and diagrams", () => {
    const c = normalize({ type: "bar", labels: ["A", "B"], series: [{ label: "n", data: [3, "4"] }] });
    expect(c.ok && c.spec.type === "chart" && c.spec.kind === "bar" && c.spec.series[0].data).toEqual([3, 4]);
    const v = normalize({ type: "vectors", vectors: [[3, 1], { x: -1, y: 2, label: "b" }], sum: true });
    expect(v.ok && v.spec.type === "vectors" && v.spec.vectors.map((x) => x.label)).toEqual(["a", "b"]);
    const d = normalize({ type: "diagram", edges: [["Atom", "Molecule", "bonds"], ["Molecule", "Reaction"]] });
    expect(d.ok && d.spec.type === "diagram" && d.spec.nodes.map((n) => n.id)).toEqual(["Atom", "Molecule", "Reaction"]);
  });

  it("lays a diagram out in layers by longest path, surviving cycles", () => {
    const d = (normalize({ type: "diagram", edges: [["a", "b"], ["b", "c"], ["a", "c"], ["c", "a"]] }) as { spec: DiagramSpec }).spec;
    const { layer } = layoutDiagram(d);
    expect(layer.get("b")! < layer.get("c")!).toBe(true);
    expect(new Set(layer.values()).size).toBeGreaterThan(1);
  });

  it("picks round tick marks", () => {
    expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceTicks(-1, 1, 4)).toEqual([-1, -0.5, 0, 0.5, 1]);
  });
});
