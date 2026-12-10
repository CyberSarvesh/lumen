import { describe, expect, it } from "vitest";
import { inArc, layoutConcepts, ringAt, spread } from "../light";
import { analyse, relationTo } from "../graphMath";
import type { ConceptNode, GraphEdge } from "../../types/lumen";

describe("spread", () => {
  it("keeps items where they want to be when there is room", () => {
    const m = spread(
      [
        { id: "a", want: 0 },
        { id: "b", want: 1 },
      ],
      0.5
    );
    expect(m.get("a")).toBeCloseTo(0);
    expect(m.get("b")).toBeCloseTo(1);
  });

  it("pushes crowded items apart symmetrically around their wish", () => {
    const m = spread(
      [
        { id: "a", want: 0 },
        { id: "b", want: 0 },
        { id: "c", want: 0 },
      ],
      1
    );
    const v = ["a", "b", "c"].map((k) => m.get(k)!).sort((x, y) => x - y);
    expect(v[0]).toBeCloseTo(-1);
    expect(v[1]).toBeCloseTo(0);
    expect(v[2]).toBeCloseTo(1);
  });

  it("keeps order and the minimum gap", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: String(i), want: Math.sin(i) * 0.3 }));
    const m = spread(items, 0.1);
    const sorted = [...items].sort((a, b) => a.want - b.want).map((i) => m.get(i.id)!);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(0.1 - 1e-9);
  });

  it("stays inside bounds, shrinking the gap if it must", () => {
    const items = Array.from({ length: 5 }, (_, i) => ({ id: String(i), want: 10 }));
    const m = spread(items, 1, 0, 2);
    for (const v of m.values()) {
      expect(v).toBeGreaterThanOrEqual(-1e-9);
      expect(v).toBeLessThanOrEqual(2 + 1e-9);
    }
  });
});

const node = (id: string, subject: string): ConceptNode => ({
  id,
  name: id,
  subject,
  description: "",
  mastery: 0.5,
  confidence: 0.5,
  importance: 0.5,
  last_reviewed: "",
  next_review: "",
  due_for_review: false,
  unresolved_misconception_count: 0,
});
const pre = (s: string, t: string): GraphEdge => ({ id: `${s}-${t}`, source: s, target: t, edge_type: "PREREQUISITE_OF" });

describe("layoutConcepts", () => {
  const concepts = [
    node("a", "maths"),
    node("b", "maths"),
    node("c", "maths"),
    node("d", "maths"),
    node("e", "ai"),
    node("f", "physics"),
  ];
  const edges = [pre("a", "c"), pre("b", "d"), pre("c", "e"), pre("a", "f")];
  const L = layoutConcepts(concepts, edges);

  it("puts each idea one ring out from its deepest prerequisite", () => {
    expect(L.byId.get("a")!.depth).toBe(0);
    expect(L.byId.get("c")!.depth).toBe(1);
    expect(L.byId.get("e")!.depth).toBe(2);
  });

  it("has rings that grow outward and end at 1", () => {
    for (let d = 1; d < L.radii.length; d++) expect(L.radii[d]).toBeGreaterThan(L.radii[d - 1]);
    expect(L.radii[L.radii.length - 1]).toBeCloseTo(1);
  });

  it("keeps each idea inside its subject's sector", () => {
    for (const n of L.nodes) {
      const s = L.sectors.find((x) => x.subject === n.concept.subject)!;
      expect(n.angle).toBeGreaterThanOrEqual(s.start - 1e-9);
      expect(n.angle).toBeLessThanOrEqual(s.end + 1e-9);
    }
  });

  it("does not cross lines it can avoid: c sits on a's side, d on b's", () => {
    const ang = (id: string) => L.byId.get(id)!.angle;
    expect(Math.sign(ang("c") - ang("d"))).toBe(Math.sign(ang("a") - ang("b")));
  });

  it("survives a prerequisite cycle", () => {
    expect(() => layoutConcepts([node("x", "maths"), node("y", "maths")], [pre("x", "y"), pre("y", "x")])).not.toThrow();
  });
});


describe("relationTo", () => {
  const c = (id: string) => ({ id, name: id.toUpperCase(), mastery: 0.5, importance: 0.5 }) as never;
  const e = (s: string, t: string) => ({ id: `${s}-${t}`, source: s, target: t, edge_type: "PREREQUISITE_OF" });
  // a -> b -> f -> d -> e ; x apart
  const A = analyse([c("a"), c("b"), c("f"), c("d"), c("e"), c("x")], [e("a", "b"), e("b", "f"), e("f", "d"), e("d", "e")]);

  it("says where an idea sits relative to the lesson's idea", () => {
    expect(relationTo(A, "f", "f")).toBe("the idea of this lesson");
    expect(relationTo(A, "f", "b")).toBe("F rests on it");
    expect(relationTo(A, "f", "d")).toBe("it opens once F is lit");
    expect(relationTo(A, "f", "a")).toBe("beneath F, 2 steps down");
    expect(relationTo(A, "f", "e")).toBe("2 steps beyond F");
    expect(relationTo(A, "f", "x")).toBe("elsewhere on your map");
    expect(relationTo(A, "f", "a", ["a", "b", "f"])).toBe("step 1 of 3 on your way");
    expect(relationTo(A, null, "a")).toBe("on your map");
  });
});

describe("ringAt", () => {
  const L = {
    radii: [0.2, 0.6, 1],
    sectors: [
      { subject: "maths", label: "Mathematics", start: -Math.PI / 2 - 0.9, end: -Math.PI / 2 + 0.9 },
      { subject: "physics", label: "Physics", start: (5 * Math.PI) / 6 - 0.9, end: (5 * Math.PI) / 6 + 0.9 },
    ],
  };
  it("finds the nearest ring within tolerance, and its sector", () => {
    // straight up is Mathematics (canvas y points down)
    expect(ringAt(L, 0, -0.61, 0.03)).toEqual({ depth: 1, subject: "maths", label: "Mathematics" });
    expect(ringAt(L, 0, -0.4, 0.03)).toBeNull();
    // physics sits across ±π: the arc test wraps
    expect(ringAt(L, -1, 0.02, 0.03)?.subject).toBe("physics");
    // in a gap between sectors: the ring, but no subject
    expect(ringAt(L, 1, 0, 0.03)).toEqual({ depth: 2, subject: null, label: null });
  });
  it("tests arcs across the seam", () => {
    expect(inArc(Math.PI - 0.1, Math.PI - 0.5, -Math.PI + 0.5)).toBe(true);
    expect(inArc(-Math.PI + 0.1, Math.PI - 0.5, -Math.PI + 0.5)).toBe(true);
    expect(inArc(0, Math.PI - 0.5, -Math.PI + 0.5)).toBe(false);
  });
});
